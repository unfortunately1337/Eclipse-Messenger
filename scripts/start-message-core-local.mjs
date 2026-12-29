// Starts only the local Rust service; never contacts the production host.
import nextEnv from "@next/env";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";

nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const name="eclipse-message-core-local", backup=name+"-before", label="eclipse.local.component";
const docker=(...args)=>execFileSync("docker",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function reachable(url, fallback) {
  return new Promise(resolve=>{const socket=net.connect({host:url.hostname,port:Number(url.port||fallback)});
    socket.setTimeout(2000);socket.once("connect",()=>{socket.destroy();resolve(true);});socket.once("timeout",()=>{socket.destroy();resolve(false);});socket.once("error",()=>resolve(false));});
}
function localUrl(value, protocols) {
  const url=new URL(value||"");
  if(!protocols.includes(url.protocol)||!["localhost","127.0.0.1","[::1]"].includes(url.hostname))throw Error("This helper requires local PostgreSQL and Redis URLs");
  return url;
}
let previous=false,started=false;
try {
  const database=localUrl(process.env.DATABASE_URL,["postgres:","postgresql:"]);
  const redis=localUrl(process.env.REDIS_URL,["redis:"]);
  if(!(await reachable(database,5432))||!(await reachable(redis,6379)))throw Error("Local PostgreSQL/Redis are unavailable. Start docker compose up -d postgres redis first");
  docker("image","inspect","eclipse-message-core:local");
  if(database.searchParams.get("schema")&&!['public'].includes(database.searchParams.get("schema")))throw Error("This helper requires the public Prisma schema");
  for(const key of ["schema","connection_limit","pool_timeout","pgbouncer"])database.searchParams.delete(key);
  database.hostname="host.docker.internal";redis.hostname="host.docker.internal";
  const authKey=/^[a-f\d]{64}$/i.test(process.env.MESSAGE_CORE_AUTH_KEY||"")?process.env.MESSAGE_CORE_AUTH_KEY:randomBytes(32).toString("hex");
  const directory=path.resolve(".cache/message-core");await mkdir(directory,{recursive:true});
  const envFile=path.join(directory,"local.env");
  await writeFile(envFile,`MESSAGE_CORE_DATABASE_URL=${database.href}\nREDIS_URL=${redis.href}\nMESSAGE_CORE_AUTH_KEY=${authKey}\nRUST_LOG=warn\n`,{mode:0o600});
  const existing=docker("ps","-a","--filter",`name=^/${name}$`,"--format","{{.Names}}");
  if(existing){
    if(docker("inspect","--format",`{{index .Config.Labels "${label}"}}`,name)!=="message-core")throw Error("The local container name belongs to another service");
    if(docker("ps","-a","--filter",`name=^/${backup}$`,"--format","{{.Names}}"))throw Error("A previous local rollback container still exists");
    docker("stop",name);docker("rename",name,backup);previous=true;
  }
  docker("run","-d","--name",name,"--label",`${label}=message-core`,"--restart","unless-stopped","--read-only","--cap-drop","ALL","--security-opt","no-new-privileges:true","--memory","192m","--cpus","1","-p","127.0.0.1:3012:3012","--env-file",envFile,"eclipse-message-core:local");started=true;
  let healthy=false;
  for(let n=0;n<50;n++){try{healthy=(await fetch("http://127.0.0.1:3012/health",{signal:AbortSignal.timeout(1000)})).ok;}catch{}if(healthy)break;await delay(200);}
  if(!healthy)throw Error("The local Rust core did not pass its database/Redis health check; configuration was not activated");
  const file=path.resolve(".env.local");let contents=await readFile(file,"utf8").catch(()=>"");
  for(const [key,value]of[["MESSAGE_CORE_URL","http://127.0.0.1:3012"],["MESSAGE_CORE_AUTH_KEY",authKey]]){
    const pattern=new RegExp(`^${key}=.*$`,"m");contents=pattern.test(contents)?contents.replace(pattern,`${key}=${value}`):contents.replace(/\s*$/,"")+`\n${key}=${value}\n`;
  }
  await writeFile(file,contents,{mode:0o600});
  if(previous)docker("rm",backup);
  console.log("Local Rust message core is healthy and configured in .env.local. Restart the local Next.js process if it is already running.");
} catch(error) {
  if(started)try{docker("rm","-f",name);}catch{}
  if(previous)try{docker("rename",backup,name);docker("start",name);}catch{}
  // execFile failures can include arguments. Never print configuration or keys.
  console.error(error?.status!==undefined?"Unable to start the local Rust service. Check Docker and the local database schema.":error.message);
  process.exitCode=1;
}
