// Isolated real PostgreSQL + Redis + Rust tests. Never reads the project's env.
import { execFileSync, spawn } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { performance } from "node:perf_hooks";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import Redis from "ioredis";

const run = (...args) => execFileSync("docker", args, { encoding:"utf8", stdio:["ignore","pipe","pipe"] }).trim();
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
const port = () => new Promise(resolve => { const server=createServer();server.listen(0,"127.0.0.1",()=>{ const p=server.address().port;server.close(()=>resolve(p)); }); });
const id=randomUUID().slice(0,8), network=`eclipse-core-test-${id}`, pg=`${network}-pg`, cache=`${network}-redis`, core=`${network}-rust`;
const created=[]; const results=[]; let prisma, redis;
const authKey=randomBytes(32).toString("hex");
const check=async(name,test)=>{const start=performance.now();await test();results.push({name,ms:Math.round(performance.now()-start)});console.log("PASS "+name);};
const env={...process.env};delete env.DATABASE_URL;delete env.REDIS_URL;delete env.MESSAGE_CORE_URL;
try {
  if(process.argv.includes("--build"))run("build","-t","eclipse-message-core:local","services/message-core");
  const [pgPort,redisPort,corePort]=await Promise.all([port(),port(),port()]);
  run("network","create",network);created.push(network);
  run("run","-d","--name",pg,"--network",network,"-p",`127.0.0.1:${pgPort}:5432`,"-e","POSTGRES_HOST_AUTH_METHOD=trust","postgres:16");created.push(pg);
  run("run","-d","--name",cache,"--network",network,"-p",`127.0.0.1:${redisPort}:6379`,"redis:7-alpine");created.push(cache);
  for(let n=0;;n++){try{run("exec",pg,"pg_isready","-U","postgres");break;}catch{if(n>60)throw Error("Fixture PostgreSQL unavailable");await wait(200);}}
  const databaseUrl=`postgresql://postgres@127.0.0.1:${pgPort}/postgres?schema=public`;
  await new Promise((resolve,reject)=>{const child=spawn(process.execPath,["node_modules/prisma/build/index.js","db","push","--skip-generate"],{env:{...env,DATABASE_URL:databaseUrl},stdio:["ignore","pipe","pipe"]});let output="";child.stdout.on("data",x=>output+=x);child.stderr.on("data",x=>output+=x);child.on("exit",code=>code===0?resolve():reject(Error("Fixture schema failed: "+output)));child.on("error",reject);});
  execFileSync("docker",["exec","-i",pg,"psql","-v","ON_ERROR_STOP=1","-U","postgres"],{input:readFileSync("prisma/migrations/20260930141000_shared_key_rotation_guards/migration.sql"),stdio:["pipe","pipe","pipe"]});
  prisma=new PrismaClient({datasourceUrl:databaseUrl});redis=new Redis(`redis://127.0.0.1:${redisPort}`,{maxRetriesPerRequest:1});
  for(const who of ["alice","bob","mallory"])await prisma.user.create({data:{id:who,link:who,displayName:who,passwordHash:"fixture-only"}});
  for(const [chat,type,owner]of[["direct","direct",null],["other","direct",null],["saved","saved","alice"]])await prisma.conversation.create({data:{id:chat,type,ownerUserId:owner,participants:{create:(type==="saved"?["alice"]:["alice","bob"]).map(userId=>({userId}))}}});
  await prisma.group.create({data:{id:"group",ownerId:"alice",link:"fixture-group",name:"Group",members:{create:[{userId:"alice",role:"owner"},{userId:"bob"}]}}});
  await prisma.channel.create({data:{id:"channel",ownerId:"alice",link:"fixture-channel",name:"Channel",subscribers:{create:[{userId:"bob",role:"admin",canPostMessages:true}]}}});
  await prisma.groupE2EKey.create({data:{groupId:"group",version:1,status:"active",createdById:"alice"}});
  await prisma.channelE2EKey.create({data:{channelId:"channel",version:1,status:"active",createdById:"alice"}});
  for(const who of ["alice","bob","mallory"])await redis.set(`session:${who}-session`,JSON.stringify({userId:who}),"EX",600);
  run("run","-d","--name",core,"--network",network,"-p",`127.0.0.1:${corePort}:3012`,"--memory","192m","--cpus","1","-e",`REDIS_URL=redis://${cache}:6379`,"-e",`MESSAGE_CORE_AUTH_KEY=${authKey}`,"-e",`MESSAGE_CORE_DATABASE_URL=postgresql://postgres@${pg}:5432/postgres`,"eclipse-message-core:local");created.push(core);
  const base=`http://127.0.0.1:${corePort}`;
  for(let n=0;;n++){try{if((await fetch(base+"/health")).status===200)break;}catch{}if(n>60)throw Error("Rust core unavailable: "+run("logs",core));await wait(200);}
  const message=(kind="direct",extra={})=>({kind,scopeId:kind,senderId:"alice",peerId:"bob",messageId:randomUUID(),cipherText:Buffer.from("opaque v3 envelope "+"x".repeat(900)).toString("base64"),iv:Buffer.alloc(12,1).toString("base64"),encryptedKeyForSender:Buffer.alloc(256,2).toString("base64"),encryptedKeyForRecipient:Buffer.alloc(256,3).toString("base64"),replyToMessageId:null,keyVersion:1,...extra});
  const grant=async(m,extra={})=>{const body=JSON.stringify({userId:m.senderId,sessionId:m.senderId+"-session",issuedAt:Date.now(),nonce:randomUUID(),message:m,...extra});return{body,signature:createHmac("sha256",Buffer.from(authKey,"hex")).update("eclipse:message-core:v1:").update(body).digest("hex")};};
  const request=async(packet,headers={})=>{const r=await fetch(base+"/internal/messages/create",{method:"POST",headers:{"Content-Type":"application/json","X-Eclipse-Core-Signature":packet.signature??"",...headers},body:packet.body??"{}"});return{status:r.status,body:await r.json()};};
  const send=async(m,extra)=>request(await grant(m,extra));
  await check("direct, saved, group and channel retain ciphertext and response fields",async()=>{
    for(const kind of ["direct","saved","group","channel"]){const m=message(kind);const r=await send(m);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.message.id,m.messageId);assert.equal(r.body.message.cipherText,m.cipherText);assert.equal(r.body.message.iv,m.iv);assert.match(r.body.message.createdAt,/Z$/);const table=kind==="group"?prisma.groupMessage:kind==="channel"?prisma.channelPost:prisma.message;assert.equal(r.body.message.createdAt,(await table.findUnique({where:{id:m.messageId}})).createdAt.toISOString());}
  });
  await check("grants are single-use, expire, bind sender and reject browser requests",async()=>{
    const m=message(),token=await grant(m);assert.equal((await request(token,{Origin:"https://evil.invalid"})).status,403);assert.equal((await request(token)).status,200);assert.equal((await request(token)).status,403);
    assert.equal((await send(message(),{issuedAt:Date.now()-16_000})).status,403);
    assert.equal((await send(message(),{userId:"bob"})).status,400);
    assert.equal((await request(randomUUID())).status,403);
    const valid=await grant(message());assert.equal((await request({...valid,body:valid.body.replace('"alice"','"mallory"')})).status,403);
  });
  await check("revoked sessions and non-members cannot write or read another envelope",async()=>{
    assert.equal((await send(message(),{sessionId:"revoked"})).status,401);
    for(const kind of ["direct","saved","group","channel"])assert.equal((await send(message(kind,{senderId:"mallory"}))).status,403);
    assert.equal(await prisma.message.count({where:{senderId:"mallory"}}),0);
  });
  await check("content-bound retries and concurrent tabs create one immutable message",async()=>{
    const m=message();const replies=await Promise.all(Array.from({length:16},()=>send(m)));assert(replies.every(r=>r.status===200));assert.equal(new Set(replies.map(r=>r.body.message.createdAt)).size,1);assert.equal(await prisma.message.count({where:{id:m.messageId}}),1);
    assert.equal((await send({...m,cipherText:Buffer.from("different".repeat(10)).toString("base64")})).status,409);
    assert.equal((await send({...m,scopeId:"other"})).status,409);
    assert.equal((await send({...m,encryptedKeyForRecipient:Buffer.alloc(256,9).toString("base64")})).status,409);
  });
  await check("membership permissions and shared key rotation stay authoritative",async()=>{
    await prisma.groupMember.update({where:{groupId_userId:{groupId:"group",userId:"bob"}},data:{canPostMessages:false}});
    assert.equal((await send(message("group",{senderId:"bob"}))).status,403);
    await prisma.channelSubscriber.update({where:{channelId_userId:{channelId:"channel",userId:"bob"}},data:{canPostMessages:false}});
    assert.equal((await send(message("channel",{senderId:"bob"}))).status,403);
    for(const kind of ["group","channel"]){const table=kind==="group"?prisma.groupE2EKey:prisma.channelE2EKey;await table.updateMany({data:{status:"rotation-required"}});const r=await send(message(kind));assert.equal(r.status,409);assert.equal(r.body.error,"ECLIPSE_KEY_ROTATION_REQUIRED");await table.updateMany({data:{status:"active"}});}
    await prisma.groupMember.delete({where:{groupId_userId:{groupId:"group",userId:"bob"}}});
    assert.equal((await send(message("group"))).status,409);
    assert.equal((await prisma.groupE2EKey.findFirst()).status,"rotation-required");
  });
  await check("large request bodies are bounded before JSON allocation",async()=>{
    const body='x'.repeat(2_100_001),signature=createHmac('sha256',Buffer.from(authKey,'hex')).update('eclipse:message-core:v1:').update(body).digest('hex');
    const response=await fetch(base+'/internal/messages/create',{method:'POST',headers:{'X-Eclipse-Core-Signature':signature},body});assert.equal(response.status,413);await response.body?.cancel();
  });
  await check("message and dialog timestamp commit atomically",async()=>{
    await prisma.$executeRawUnsafe(`CREATE FUNCTION fixture_fail_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."title" = 'fixture-fail' THEN RAISE EXCEPTION 'fixture failure'; END IF; RETURN NEW; END $$`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER fixture_failure BEFORE UPDATE ON "Conversation" FOR EACH ROW EXECUTE FUNCTION fixture_fail_update()`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "Conversation" DISABLE TRIGGER fixture_failure`);await prisma.conversation.update({where:{id:"other"},data:{title:"fixture-fail"}});await prisma.$executeRawUnsafe(`ALTER TABLE "Conversation" ENABLE TRIGGER fixture_failure`);
    const m=message("direct",{scopeId:"other"});assert.equal((await send(m)).status,503);assert.equal(await prisma.message.count({where:{id:m.messageId}}),0);
    await prisma.$executeRawUnsafe(`DROP TRIGGER fixture_failure ON "Conversation"`);await prisma.$executeRawUnsafe(`DROP FUNCTION fixture_fail_update()`);
  });
  // Includes HTTP + grant issue/consume + session validation + SQL in Rust.
  const measure=async task=>{const samples=[];for(let n=0;n<140;n++){const at=performance.now();await task();if(n>=20)samples.push(performance.now()-at);}samples.sort((a,b)=>a-b);return{samples:samples.length,p50Ms:+samples[Math.floor(samples.length*.5)].toFixed(2),p95Ms:+samples[Math.floor(samples.length*.95)].toFixed(2)};};
  const baseline=process.argv.includes("--benchmark")?await measure(async()=>{const m=message();await prisma.$queryRawUnsafe(`INSERT INTO "Message" ("id","conversationId","senderId","cipherText","iv","encryptedKeyForSender","encryptedKeyForRecipient","createdAt") VALUES ($1,'direct','alice',$2,$3,$4,$5,NOW()) RETURNING "id","createdAt"`,m.messageId,m.cipherText,m.iv,m.encryptedKeyForSender,m.encryptedKeyForRecipient);await prisma.$executeRawUnsafe(`UPDATE "Conversation" SET "updatedAt"=NOW() WHERE "id"='direct'`);}):null;
  const rust=process.argv.includes("--benchmark")?await measure(async()=>assert.equal((await send(message())).status,200)):null;
  let linux=null;
  if(process.argv.includes("--benchmark")){
  const clientImage=process.env.CORE_BENCHMARK_NODE_IMAGE || "messenger-app:performance-local";
  // A separate Linux client is essential: Windows host-to-container HTTP and
  // PostgreSQL port forwarding have different costs and cannot rank backends.
  const client=`${network}-client`;
  run("create","--name",client,"--network",network,"-e",`REDIS_URL=redis://${cache}:6379`,"-e",`MESSAGE_CORE_AUTH_KEY=${authKey}`,"-e",`CORE_BENCHMARK_DATABASE_URL=postgresql://postgres@${pg}:5432/postgres?connection_limit=4`,"-e",`CORE_BENCHMARK_URL=http://${core}:3012`,"--entrypoint","node",clientImage,"/app/core-benchmark.mjs");created.push(client);
  run("cp","scripts/benchmark-message-core.mjs",`${client}:/app/core-benchmark.mjs`);
  const linuxRaw=run("start","-a",client);linux=JSON.parse(linuxRaw.split(/\r?\n/).filter(Boolean).at(-1));
  }
  const report={date:new Date().toISOString(),note:"Local benchmark, not a production or full API result.",results,windowsPortForwarding:{baseline,rust},linux};
  mkdirSync(".cache/message-core",{recursive:true});writeFileSync(".cache/message-core/integration.json",JSON.stringify(report,null,2));console.log(linux?JSON.stringify(linux):"All Rust message-core integration checks passed");
} finally {
  await prisma?.$disconnect();await redis?.quit();
  for(const name of created.reverse())try{if(name===network)run("network","rm",name);else run("rm","-f",name);}catch{}
}
