// Real Rust + isolated Redis protocol/security/recovery tests. No production data.
import { createRequire, registerHooks } from "node:module";
import { execFile, execFileSync } from "node:child_process";
import { randomBytes, randomUUID, generateKeyPairSync, createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const require=createRequire(import.meta.url);
// Native Node TS needs an explicit extension; Next/Vitest resolve the same
// extensionless import with their bundler. Keep this bridge scoped to the test.
registerHooks({resolve(specifier,context,next){return next(specifier==="./session-security-state"&&context.parentURL?.endsWith("/lib/server/redis-adapter.ts")?"./session-security-state.ts":specifier,context);}});
const Redis=require("ioredis");
const {WebSocket}=require("next/dist/compiled/ws");
const {createRemoteRedis}=require("../lib/server/redis-adapter.ts");
const docker=(...args)=>execFileSync("docker",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
const names={network:"eclipse-realtime-test-net",redis:"eclipse-realtime-test-redis",rust:"eclipse-realtime-test-rust"};
const imageIndex=process.argv.indexOf("--image");
const runtimeImage=imageIndex===-1?null:process.argv[imageIndex+1];
if(imageIndex!==-1&&(!runtimeImage||runtimeImage.startsWith("-")||process.argv.includes("--build")))throw new Error("Provide a runtime image with --image, or use --build");
const loadCheck="burst order, account isolation and local delivery latency under load";
const idleCheck="Redis traffic from idle WebSocket heartbeats";
const benchmarkCheck=process.argv.includes("--idle-benchmark")?idleCheck:process.argv.includes("--benchmark")?loadCheck:null;
let redis;const sockets=new Set();const results=[];const created=new Set();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function check(name,fn){if(benchmarkCheck&&name!==benchmarkCheck)return;const at=performance.now();await fn();results.push({name,ms:Math.round(performance.now()-at)});console.log(`PASS ${name}`);}
async function redisOutputBytes() {
  const info=await redis.info("stats");
  return Number(/^total_net_output_bytes:(\d+)/m.exec(info)?.[1]);
}
const session=async(user,sid=randomUUID())=>{await redis.set(`session:${sid}`,JSON.stringify({userId:user,createdAt:new Date().toISOString()}),"EX",600);return sid;};
const ticket=async(user,sid)=>{const value=randomBytes(32).toString("base64url");await redis.set(`realtime:v1:ticket:${value}`,JSON.stringify({userId:user,sessionId:sid}),"EX",30);return value;};
async function connect(user,sid,options={}){
  const key=options.ticket??await ticket(user,sid);
  const ws=new WebSocket("ws://127.0.0.1:3311/realtime/ws",{headers:{Origin:options.origin??"http://localhost:3000"}});
  sockets.add(ws);const frames=[];const listeners=new Set();
  let ackTimer,processedCursor;
  ws.on("message",raw=>{
    const frame=JSON.parse(raw);frames.push(frame);
    if(frame.type==="ping")ws.send('{"type":"pong"}');
    if(options.autoAck!==false&&frame.cursor&&frame.type!=="ready"){
      processedCursor=frame.cursor;
      ackTimer??=setTimeout(()=>{
        ackTimer=undefined;
        if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify({type:"ack",cursor:processedCursor}));
      },40);
    }
    listeners.forEach(fn=>fn(frame));
  });
  ws.on("error",()=>{});ws.on("close",()=>{clearTimeout(ackTimer);sockets.delete(ws);});
  const opened=await new Promise(resolve=>{ws.once("open",()=>resolve(true));ws.once("error",()=>resolve(false));});
  if(!opened)return{ws,frames,opened};
  function next(predicate,timeout=4000){const old=frames.find(predicate);if(old)return Promise.resolve(old);return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{listeners.delete(handler);reject(new Error("Expected frame timed out"));},timeout);function handler(frame){if(predicate(frame)){clearTimeout(timer);listeners.delete(handler);resolve(frame);}}listeners.add(handler);});}
  const deviceId=randomUUID();
  ws.send(JSON.stringify({ticket:key,cursor:options.cursor??null,deviceId}));
  if(options.invalid)return{ws,frames,next,opened};
  await next(frame=>frame.type==="ready");
  return{ws,frames,next,opened,deviceId,async request(operation,input){const id=randomUUID();ws.send(JSON.stringify({type:"command",id,operation,input}));return next(frame=>frame.type==="result"&&frame.id===id);}};
}
async function append(user,name,data,extra={}){
  const event={id:randomUUID(),name,data,at:Date.now(),...extra};
  await createRemoteRedis(redis).appendRealtime([user],JSON.stringify(event));
  const latest=await redis.xrevrange(`realtime:v1:user:${user}`,"+","-","COUNT",1);
  return{id:latest[0][0],event};
}
async function close(client){if(client.ws.readyState!==WebSocket.CLOSED){client.ws.close();await new Promise(r=>client.ws.once("close",r));}}
async function waitClosed(client){if(client.ws.readyState===WebSocket.CLOSED)return;await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error("Socket did not close")),4000);client.ws.once("close",()=>{clearTimeout(timer);resolve();});});}
try{
  if(process.argv.includes("--build")){
    const directory=fileURLToPath(new URL("../services/realtime/",import.meta.url));
    console.log("Building local Rust test toolchain and debug binary");
    docker("build","--target","toolchain","-t","eclipse-rust-toolchain:local",directory);
    docker("run","--rm","--cpus","2","--mount",`type=bind,source=${path.resolve(directory)},target=/build`,"--mount","type=volume,source=eclipse-rust-cargo,target=/usr/local/cargo","--mount","type=volume,source=eclipse-rust-target,target=/build/target","-w","/build","eclipse-rust-toolchain:local","cargo","build","--locked");
  }
  // Refuse to attach to or remove any existing container with these names.
  for(const name of [names.redis,names.rust]){let exists=false;try{docker("inspect",name);exists=true;}catch{}if(exists)throw new Error(`Test container already exists: ${name}`);}
  docker("network","create",names.network);
  created.add(names.network);
  docker("run","-d","--name",names.redis,"--network",names.network,"--memory","128m","--cpus","0.5","-p","127.0.0.1:6397:6379","redis:7-alpine","redis-server","--save","","--appendonly","no");
  created.add(names.redis);
  redis=new Redis("redis://127.0.0.1:6397",{maxRetriesPerRequest:1});await redis.ping();
  const testKey=generateKeyPairSync("ec",{namedCurve:"prime256v1"}).privateKey;
  process.env.WEB_PUSH_PRIVATE_KEY_PEM=testKey.export({type:"pkcs8",format:"pem"});
  const serviceImage=runtimeImage?[runtimeImage]:["--mount","type=volume,source=eclipse-rust-target,target=/runtime","eclipse-rust-toolchain:local","/runtime/debug/eclipse-realtime"];
  docker("run","-d","--name",names.rust,"--network",names.network,"--memory","256m","--cpus","2","-p","127.0.0.1:3311:3011","-e",`REDIS_URL=redis://${names.redis}:6379`,"-e","REALTIME_ALLOWED_ORIGINS=http://localhost:3000","-e","WEB_PUSH_PRIVATE_KEY_PEM","-e","RUST_LOG=warn",...serviceImage);
  delete process.env.WEB_PUSH_PRIVATE_KEY_PEM;
  created.add(names.rust);
  for(let i=0;i<40;i++){try{if((await fetch("http://127.0.0.1:3311/health")).ok)break;}catch{}await wait(100);}
  const serviceBinary=runtimeImage?"/usr/local/bin/eclipse-realtime":"/runtime/debug/eclipse-realtime";
  await check("container readiness follows Redis availability",async()=>{
    assert.equal(docker("exec",names.rust,serviceBinary,"--healthcheck"),"");
    docker("pause",names.redis);
    try {assert.throws(()=>docker("exec",names.rust,serviceBinary,"--healthcheck"));}
    finally {docker("unpause",names.redis);}
    assert.equal(docker("exec",names.rust,serviceBinary,"--healthcheck"),"");
  });
  const alice="test-alice",bob="test-bob",aliceSid=await session(alice),bobSid=await session(bob);
  await check("an authenticated socket answers a bidirectional transport probe", async () => {
    const client = await connect(alice, aliceSid);
    assert.equal((await client.next(frame => frame.type === "ready")).probe, true);
    client.ws.send('{"type":"probe"}');
    await client.next(frame => frame.type === "probe-ack", 1200);
    client.ws.close();
    await waitClosed(client);
  });
  if(benchmarkCheck===idleCheck){
    await check(idleCheck,async()=>{
      const users=await Promise.all(Array.from({length:48},async(_,index)=>{
        const user=`idle-${index}`;
        return {user,sid:await session(user)};
      }));
      await Promise.all(users.map(({user})=>append(user,"message:new",{text:"x".repeat(8192)})));
      const readers=await Promise.all(users.map(({user,sid})=>connect(user,sid)));
      const commandCounts=async()=>{
        const info=await redis.info("commandstats");
        return Object.fromEntries([...info.matchAll(/^cmdstat_(\w+):calls=(\d+)/gm)].map(([,command,count])=>[command,Number(count)]));
      };
      await Promise.all(readers.map(client=>client.next(frame=>frame.type==="resync")));
      await wait(300);
      const scoresBefore=await Promise.all(users.map(({sid})=>redis.zrange(`realtime:v1:connections:${sid}`,0,0,"WITHSCORES")));
      const before=await commandCounts();
      await Promise.all(readers.map(client=>client.next(frame=>frame.type==="ping",14_000)));
      await wait(300);
      const after=await commandCounts();
      const scoresAfter=await Promise.all(users.map(({sid})=>redis.zrange(`realtime:v1:connections:${sid}`,0,0,"WITHSCORES")));
      scoresAfter.forEach(([id,score],index)=>{
        assert.equal(id,scoresBefore[index][0]);
        assert(Number(score)>Number(scoresBefore[index][1]));
      });
      const commands=Object.fromEntries(["multi","exec","evalsha","zadd","expire","xrange","xlen"].map(name=>[name,(after[name]??0)-(before[name]??0)]));
      console.log(JSON.stringify({sockets:readers.length,commands}));
      await Promise.all(readers.map(close));
    });
  }
  await check("rejects foreign Origin before accepting a socket",async()=>{const c=await connect(alice,aliceSid,{origin:"https://evil.test"});assert.equal(c.opened,false);});
  await check("single-use tickets cannot be replayed",async()=>{const key=await ticket(alice,aliceSid);const a=await connect(alice,aliceSid,{ticket:key});const b=await connect(alice,aliceSid,{ticket:key,invalid:true});await waitClosed(b);assert(!b.frames.some(f=>f.type==="ready"));await close(a);});
  const a=await connect(alice,aliceSid),b=await connect(bob,bobSid);
  await check("legacy login events expose public device handles instead of bearer cookies",async()=>{
    const hiddenToken=randomUUID(),expected=`device_${createHash("sha256").update(`eclipse-device-v1:${hiddenToken}`).digest("hex")}`;
    for(const [name,data] of [["session:created",{sessionId:hiddenToken}],["message:new",{systemPayload:{eventType:"new_login",metadata:{sessionId:hiddenToken}}}]]){
      const {event}=await append(alice,name,data),received=await a.next(f=>f.id===event.id);
      assert(!JSON.stringify(received).includes(hiddenToken));assert(JSON.stringify(received).includes(expected));
    }
  });
  await check("delivers every existing business event over the same socket",async()=>{
    const events=["bot:changed","bot:ui-changed","call:changed","call:signal","channel:added","channel:e2e-rotate","channel:role-updated","channel:updated","chat:deleted","group:added","group:e2e-rotate","group:role-updated","group:updated","message:deleted","message:edited","message:new","message:pins-updated","message:read","poll:update","profile:updated","reaction:update","recording:update","secret:accepted","secret:created","secret:deleted","sending:update","session:created","session:destroyed","shared:e2e-key-ready","typing:update"];
    for(const name of events){const {event}=await append(alice,name,{test:true});const received=await a.next(f=>f.id===event.id);assert.equal(received.name,name);}
    assert(!b.frames.some(f=>f.type==="event"));
  });
  await check("replays missed events in commit order after reconnect and persists device ACK",async()=>{
    const baseline=await append(alice,"message:new",{id:"baseline"});await a.next(f=>f.id===baseline.event.id);await close(a);
    const expected=[];for(let i=0;i<32;i++)expected.push(await append(alice,"message:edited",{index:i}));
    const c=await connect(alice,aliceSid,{cursor:baseline.id});await c.next(f=>f.id===expected.at(-1).event.id);
    assert.deepEqual(c.frames.filter(f=>f.name==="message:edited").map(f=>f.data.index),Array.from({length:32},(_,i)=>i));
    c.ws.send(JSON.stringify({type:"ack",cursor:expected.at(-1).id}));await wait(30);
    assert.equal(await redis.get(`realtime:v1:ack:${aliceSid}:${c.deviceId}`),expected.at(-1).id);
    await close(c);
  });
  await check("a slow client replays a 570-event history without overflowing its queue",async()=>{
    const user="slow-replay",sid=await session(user);
    const backlog=570,window=128,streamKey=`realtime:v1:user:${user}`;
    const base=await append(user,"message:new",{id:"start"});
    const pending=redis.pipeline();
    for(let index=0;index<backlog;index++){
      pending.xadd(streamKey,"*","event",JSON.stringify({id:`replayed-${index}`,name:"message:new",data:{index},at:Date.now()}));
    }
    assert((await pending.exec()).every(([error])=>!error));
    const client=await connect(user,sid,{cursor:base.id,autoAck:false});
    const received=()=>client.frames.filter(frame=>frame.type==="event");
    const firstWindow=await client.next(frame=>frame.id===`replayed-${window-1}`);
    const end=await redis.xrevrange(streamKey,"+","-","COUNT",1);
    client.ws.send(JSON.stringify({type:"ack",cursor:end[0][0]}));
    assert.equal((await client.request("presence",{userIds:[]})).status,200);
    await wait(100);
    assert.equal(received().length,window,"Unsent cursors do not release the replay window");
    let latest=firstWindow;
    for(let offset=window;offset<backlog;offset+=window){
      client.ws.send(JSON.stringify({type:"ack",cursor:latest.cursor}));
      latest=await client.next(frame=>frame.id===`replayed-${Math.min(offset+window,backlog)-1}`);
    }
    client.ws.send(JSON.stringify({type:"ack",cursor:latest.cursor}));
    assert.deepEqual(received().map(frame=>frame.data.index),Array.from({length:backlog},(_,index)=>index));
    assert.equal(client.ws.readyState,WebSocket.OPEN);
    await close(client);
  });
  await check("never replays expired typing and requests resync after a trimmed history",async()=>{
    const base=await append(alice,"message:new",{id:"before-expiry"});const stale=await append(alice,"typing:update",{isTyping:true},{expiresAt:Date.now()-1});
    const fresh=await append(alice,"message:read",{id:"fresh"});const c=await connect(alice,aliceSid,{cursor:base.id});await c.next(f=>f.id===fresh.event.id);assert(!c.frames.some(f=>f.id===stale.event.id));await close(c);
    await redis.xtrim(`realtime:v1:user:${alice}`,"MAXLEN",1);const d=await connect(alice,aliceSid,{cursor:base.id});await d.next(f=>f.type==="resync");await close(d);
  });
  await check("Rust signaling enforces session/tab ownership and idempotent ordered SDP/ICE",async()=>{
    const c=await connect(alice,aliceSid);const callId=randomUUID(),clientA=randomUUID(),clientB=randomUUID(),epoch=randomUUID();
    await redis.set(`calls:v1:record:${callId}`,JSON.stringify({id:callId,kind:"direct",transport:"p2p",status:"active",invitedIds:[alice,bob],callerId:alice,expiresAt:Date.now()+600000,parties:{[alice]:{sessionId:aliceSid,lastSeen:Date.now()},[bob]:{sessionId:bobSid,lastSeen:Date.now()}}}));
    for(const [user,sid,client]of[[alice,aliceSid,clientA],[bob,bobSid,clientB]])await redis.set(`calls:p2p:v1:lease:${callId}:${user}`,JSON.stringify([sid,client]),"EX",120);
    const message={id:randomUUID(),clientId:clientA,epoch,payload:{type:"description",negotiationId:randomUUID(),description:{type:"offer",sdp:"v=0\r\n"}}};
    for(let i=0;i<2;i++)assert.equal((await c.request("call-signal-send",{callId,message})).status,200);
    await b.next(f=>f.name==="call:signal"&&f.data.id===callId);
    const inbox=await b.request("call-signal-read",{callId,clientId:clientB,after:0});assert.equal(inbox.status,200);assert.equal(inbox.body.data.messages.length,1);assert.equal(inbox.body.data.messages[0].sequence,1);
    const wrong=await c.request("call-signal-send",{callId,message:{...message,id:randomUUID(),clientId:randomUUID()}});assert.equal(wrong.status,409);
    const outsiderSid=await session("outsider");const outsider=await connect("outsider",outsiderSid);assert.equal((await outsider.request("call-signal-read",{callId,clientId:randomUUID(),after:0})).status,403);await close(outsider);
    assert.equal((await c.request("call-signal-send",{callId,message:{...message,recipientId:"victim"}})).status,400);
    const record=JSON.parse(await redis.get(`calls:v1:record:${callId}`));record.status="ringing";record.createdAt=Date.now()-46000;await redis.set(`calls:v1:record:${callId}`,JSON.stringify(record));
    assert.equal((await c.request("call-signal-read",{callId,clientId:clientA,after:0})).status,410);
    await close(c);
  });
  await check("sockets fail closed after session revocation without leaking later events",async()=>{
    const sid=await session("revoked"),c=await connect("revoked",sid);await redis.del(`session:${sid}`);await append("revoked","message:new",{text:"must never arrive"});await waitClosed(c);assert(!c.frames.some(f=>f.type==="event"));
  });
  await check("presence never exposes online status without an authorized interaction lease",async()=>{
    const sid=await session("presence"),c=await connect("presence",sid);
    await redis.set("presence:interaction:v1:presence:visible",String(Date.now()+30000),"EX",30);
    const response=await c.request("presence",{userIds:["visible","hidden","system:importbot"]});
    assert.equal(response.status,200);assert.deepEqual(response.body.data.onlineUserIds,["visible"]);assert.deepEqual(response.body.data.lastSeenAtByUserId,{});await close(c);
  });
  await check("notification visibility and muted chats are bound to the socket account",async()=>{
    const sid=await session("view-state"),c=await connect("view-state",sid),tabId=randomUUID();
    assert.equal((await c.request("notification-state",{userId:"victim",tabId,chatId:"secret"})).status,409);
    assert.equal((await c.request("notification-state",{userId:"view-state",tabId,chatId:"Visible",mutedChatIds:["muted"]})).status,200);
    assert.equal(await redis.get(`notifications:view:v1:view-state:${sid}:${tabId}`),"visible");assert.deepEqual(JSON.parse(await redis.get(`realtime:v1:muted:view-state:${sid}`)),["muted"]);await close(c);
  });
  await check("secondary accounts receive invalidations without private message envelopes",async()=>{
    const sid=await session("secondary"),key=await ticket(alice,aliceSid);
    await redis.set(`realtime:v1:ticket:${key}`,JSON.stringify({userId:alice,sessionId:aliceSid,secondary:{userId:"secondary",sessionId:sid}}),"EX",30);
    const c=await connect(alice,aliceSid,{ticket:key});const e=await append("secondary","message:new",{text:"PRIVATE_SECOND_ACCOUNT_PAYLOAD"});
    await c.next(f=>f.type==="account-changed");assert(!JSON.stringify(c.frames).includes("PRIVATE_SECOND_ACCOUNT_PAYLOAD"));assert(!c.frames.some(f=>f.id===e.event.id));await close(c);
  });
  await check("QR realtime sends only status, never session ids or key transfer data",async()=>{
    const qrToken=randomUUID(),key=randomBytes(32).toString("base64url"),ownerHash="owner-test";
    await redis.set(`qr-login-token:${qrToken}`,JSON.stringify({status:"pending",ownerHash}),"EX",60);
    await redis.set(`realtime:v1:ticket:${key}`,JSON.stringify({kind:"qr",qrToken,ownerHash}),"EX",30);
    const c=await connect("unused","unused",{ticket:key,invalid:true});await c.next(f=>f.type==="qr-status"&&f.status==="pending");
    await redis.set(`qr-login-token:${qrToken}`,JSON.stringify({status:"approved",ownerHash,sessionId:"PRIVATE_SESSION",keyTransfer:"PRIVATE_KEYS"}),"EX",60);
    await append(`qr-${qrToken}`,"qr:changed",{status:"approved"});await c.next(f=>f.type==="qr-status"&&f.status==="approved");
    const raw=JSON.stringify(c.frames);assert(!raw.includes("PRIVATE_SESSION"));assert(!raw.includes("PRIVATE_KEYS"));await close(c);
  });
  await check("temporary Redis failure returns unavailable without revoking a valid account",async()=>{
    const sid=await session("outage"),c=await connect("outage",sid);
    docker("pause",names.redis);
    try {const result=await c.request("presence",{userIds:[]});assert.equal(result.status,503);assert(!c.frames.some(f=>f.type==="revoked"));}
    finally {docker("unpause",names.redis);}
    assert(await redis.get(`session:${sid}`));await close(c);
  });
  await check("command saturation rejects work without dropping message delivery",async()=>{
    const user="command-burst",sid=await session(user),c=await connect(user,sid);
    const burst=Array.from({length:12},()=>randomUUID());
    docker("pause",names.redis);
    try {
      for (const id of burst) c.ws.send(JSON.stringify({type:"command",id,operation:"presence",input:{userIds:[]}}));
      const rejected=await c.next(f=>f.type==="result"&&f.status===429);
      assert(burst.includes(rejected.id));
    } finally { docker("unpause",names.redis); }
    const event=await append(user,"message:new",{id:"during-recovery"});
    await c.next(f=>f.id===event.event.id);
    await c.next(f=>burst.includes(f.id)&&f.status===200);
    assert.equal((await c.request("presence",{userIds:[]})).status,200);
    await close(c);
  });
  await check("a live socket survives a Redis outage across its heartbeat",async()=>{
    const user="heartbeat-outage",sid=await session(user),c=await connect(user,sid);
    const baseline=await append(user,"message:new",{id:"before-outage"});
    await c.next(f=>f.id===baseline.event.id);
    docker("pause",names.redis);
    try {
      await c.next(f=>f.type==="ping",16000);
      // The next history read will fail because the authority is still paused.
      await wait(2400);
      assert.equal(c.ws.readyState,WebSocket.OPEN);
      assert(!c.frames.some(f=>f.type==="revoked"));
    } finally { docker("unpause",names.redis); }
    // Omit the live notification so recovery must read durable history.
    const recovered={id:randomUUID(),name:"message:new",data:{id:"after-outage"},at:Date.now()};
    await redis.xadd(`realtime:v1:user:${user}`,"*","event",JSON.stringify(recovered));
    await c.next(f=>f.id===recovered.id,14_000);
    await close(c);
  });
  await check("secondary session verification retries without dropping primary delivery",async()=>{
    const user="primary-recovery",other="secondary-recovery";
    const sid=await session(user),otherSid=await session(other),key=await ticket(user,sid);
    await redis.set(`realtime:v1:ticket:${key}`,JSON.stringify({userId:user,sessionId:sid,secondary:{userId:other,sessionId:otherSid}}),"EX",30);
    const c=await connect(user,sid,{ticket:key});
    const changes=()=>c.frames.filter(f=>f.type==="account-changed");
    // Fail GET while still delivering the secondary pub/sub wakeup.
    await redis.call("ACL","SETUSER","default","-get");
    try {
      await redis.publish(`realtime:v1:notify:${other}`,"1");
      await wait(300);
      assert.equal(c.ws.readyState,WebSocket.OPEN);
      assert.equal(changes().length,0);
    } finally {await redis.call("ACL","SETUSER","default","+get");}
    await c.next(f=>f.type==="account-changed");
    assert.equal(changes().length,1);

    await redis.del(`session:${otherSid}`);
    await redis.publish(`realtime:v1:notify:${other}`,"1");
    const recovered=await append(user,"message:new",{id:"primary-still-connected"});
    await c.next(f=>f.id===recovered.event.id);
    await wait(100);
    assert.equal(changes().length,1);
    await close(c);
  });
  await check("fresh socket handshakes do not download the head event payload from Redis",async()=>{
    const user="large-head",sid=await session(user);
    const latest=await append(user,"message:new",{payload:"x".repeat(48*1024)});
    const before=await redisOutputBytes();
    const fresh=await Promise.all(Array.from({length:8},()=>connect(user,sid)));
    await Promise.all(fresh.map(async client=>{
      const frame=await client.next(f=>f.type==="resync");
      assert.equal(frame.cursor,latest.id);
    }));
    const bytes=await redisOutputBytes()-before;
    console.log(`8 fresh handshakes after a 48 KiB event: ${bytes} Redis output bytes`);
    assert(bytes<32*1024);
    await Promise.all(fresh.map(close));
  });
  await check("a vanished Redis stream triggers resync on the live socket",async()=>{
    const user="stream-expired",sid=await session(user),c=await connect(user,sid);
    const event=await append(user,"message:new",{id:"before-expiry"});
    await c.next(f=>f.id===event.event.id);
    await redis.del(`realtime:v1:user:${user}`);
    const received=c.frames.length;
    await redis.publish(`realtime:v1:notify:${user}`,"1");
    for(let i=0;i<40&&!c.frames.slice(received).some(f=>f.type==="resync");i++)await wait(25);
    assert(c.frames.slice(received).some(f=>f.type==="resync"&&f.cursor==="0-0"));
    await close(c);
  });
  await check("SIGTERM closes live sockets cleanly and restart replays durable history",async()=>{
    const user="restart",sid=await session(user);
    const clients=await Promise.all(Array.from({length:4},()=>connect(user,sid)));
    const base=await append(user,"message:new",{id:"before-restart"});
    await Promise.all(clients.map(client=>client.next(frame=>frame.id===base.event.id)));
    const closed=clients.map(client=>new Promise(resolve=>client.ws.once("close",resolve)));
    await promisify(execFile)("docker",["stop","-t","10",names.rust]);
    await Promise.all(clients.map(waitClosed));
    assert.deepEqual(await Promise.all(closed),[1012,1012,1012,1012]);
    assert.equal(docker("inspect","--format","{{.State.ExitCode}}",names.rust),"0");
    assert.equal(await redis.zcard(`realtime:v1:connections:${sid}`),0);

    const missed=await append(user,"message:new",{id:"during-restart"});
    docker("start",names.rust);
    for(let i=0;i<50;i++){try{if((await fetch("http://127.0.0.1:3311/health")).ok)break;}catch{}await wait(100);}
    const restored=await connect(user,sid,{cursor:base.id});
    await restored.next(f=>f.id===missed.event.id);
    assert(await redis.get(`session:${sid}`));
    await close(restored);
  });
  await check("Web Push worker consumes durable jobs and suppresses stale, muted and revoked recipients",async()=>{
    const sid=await session("push-muted");
    await redis.sadd("realtime:v1:subscriptions:push-muted","test-subscription");
    await redis.set("realtime:v1:subscription:push-muted:test-subscription",JSON.stringify({sessionId:sid,mutedChatIds:["muted"],subscription:{endpoint:"https://fcm.googleapis.com/fcm/send/local-test",keys:{p256dh:"invalid",auth:"invalid"}}}));
    const revoked=await session("push-revoked");await redis.del(`session:${revoked}`);
    await redis.sadd("realtime:v1:subscriptions:push-revoked","test-subscription");await redis.set("realtime:v1:subscription:push-revoked:test-subscription",JSON.stringify({sessionId:revoked,subscription:{endpoint:"https://fcm.googleapis.com/fcm/send/local-test",keys:{p256dh:"invalid",auth:"invalid"}}}));
    const jobs=[{userId:"expired",expiresAt:Date.now()-1,data:{messageId:"expired"}},{userId:"push-muted",expiresAt:Date.now()+60000,data:{messageId:"muted",chatId:"muted"}},{userId:"push-revoked",expiresAt:Date.now()+60000,data:{messageId:"revoked"}},{userId:bob,expiresAt:Date.now()+60000,data:{type:"call",state:"ringing",callId:randomUUID()}}];
    for(const job of jobs)await createRemoteRedis(redis).enqueuePush(JSON.stringify({id:randomUUID(),...job}));
    for(let i=0;i<40&&await redis.xlen("realtime:v1:push");i++)await wait(100);
    assert.equal(await redis.xlen("realtime:v1:push"),0);
  });
  await check(loadCheck,async()=>{
    const sid=await session("load");
    // A rich event may remain at the start of the replay buffer for hours.
    // It should not be transferred again with every small update that follows it.
    await append("load","message:new",{text:"x".repeat(32*1024)});
    const clients=await Promise.all(Array.from({length:8},()=>connect("load",sid)));const times=[];const expected=[];
    const bytesBefore=await redisOutputBytes();
    for(let i=0;i<200;i++){const start=performance.now();const event=await append("load","reaction:update",{index:i});expected.push(event.event.id);await clients[0].next(f=>f.id===event.event.id);times.push(performance.now()-start);}
    const burst=await Promise.all(Array.from({length:200},(_,i)=>append("load","reaction:update",{index:i+200})));expected.push(...burst.map(item=>item.event.id));
    for(const c of clients){await c.next(f=>f.id===expected.at(-1));assert.deepEqual(c.frames.filter(f=>f.type==="event").map(f=>f.id),expected);await close(c);}
    const redisOutput=await redisOutputBytes()-bytesBefore;
    times.sort((a,b)=>a-b);console.log(JSON.stringify({latencyMs:{p50:times[100].toFixed(2),p95:times[190].toFixed(2),max:times.at(-1).toFixed(2)},redisOutputBytes:redisOutput,events:400,devices:8}));
  });
  await close(b);console.log(JSON.stringify({passed:results.length,checks:results},null,2));
} finally {
  for(const socket of sockets)socket.terminate();if(redis)await redis.quit().catch(()=>{});
  for(const name of [names.rust,names.redis]){if(created.has(name)){try{docker("rm","-f",name);}catch{}}}
  if(created.has(names.network)){try{docker("network","rm",names.network);}catch{}}
}
