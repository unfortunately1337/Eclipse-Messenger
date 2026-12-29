import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..').replaceAll('\\','/');
const toBase64 = bytes => Buffer.from(bytes).toString('base64');
async function identity() {
  const key = await crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']);
  return {publicKeyBase64:toBase64(await crypto.subtle.exportKey('spki',key.publicKey)),privateKeyBase64:toBase64(await crypto.subtle.exportKey('pkcs8',key.privateKey))};
}
const [alice,bob] = await Promise.all([identity(),identity()]);
let currentKey = bob.publicKeyBase64;
const virtual = '/@e2ee-ui-fixture';
const entry = `import * as e from '/lib/client/e2e.ts';
import * as trust from '/lib/client/peer-key-trust.ts';
import * as runtime from '/lib/client/e2ee-v3-runtime.ts';
import * as context from '/lib/client/e2ee-v3-context.ts';
import * as envelope from '/lib/e2ee-v3-envelope.ts';
window.fixture={e,trust,runtime,context,envelope};`;
const proofRows=new Map(),certificates=new Map();let allowCertificates=false;
const hash=s=>createHash("sha256").update(Buffer.from(s,"base64")).digest("hex");
console.log('creating isolated UI server');
const server = await createServer({root,publicDir:false,configFile:false,oxc:{jsx:{runtime:'automatic'}},optimizeDeps:{noDiscovery:true,include:['react','react/jsx-runtime','react/jsx-dev-runtime','react-dom/client','radix-ui','lucide-react','dexie']},resolve:{alias:{'next/navigation':'/@qa-nav','@/lib/client/http':'/@qa-http','@':root}},server:{watch:null,host:'127.0.0.1',port:0},plugins:[{
  name:'isolated-e2ee-ui',resolveId(id){if(id===virtual)return '\0e2ee-ui';if(id==='/@qa-http')return '\0qa-http';if(id==='/@qa-nav')return '\0qa-nav';},load(id){if(id==='\0e2ee-ui')return entry;if(id==='\0qa-nav')return 'export function useRouter(){return {refresh(){},push(){},replace(){}};}';if(id==='\0qa-http')return 'export async function apiRequest(url,init){const response=await fetch(url,{...init,headers:{...init?.headers,"x-qa-owner":window.qaOwner}});const body=await response.json();if(!body.ok)throw Error(body.error);return body.data;}';},
  configureServer(vite){vite.middlewares.use((req,res,next)=>{
    if(req.url==='/fixture'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body><div id="root"></div><script type="module" src="'+virtual+'"></script></body></html>');return;}
    if(!req.url?.startsWith('/api/'))return next();
    if(req.url.startsWith('/api/e2ee/signing-certificate')){
      const finish=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true,data}));};
      if(req.method==='POST'){let body='';req.on('data',x=>body+=x);req.on('end',()=>{const c=JSON.parse(body);assert.equal(c.subjectId,req.headers['x-qa-owner']);certificates.set(c.subjectId+':'+hash(c.rsaPublicKey)+':'+hash(c.signingPublicKey),c);finish({saved:true});});return;}
      const q=new URL(req.url,'http://qa').searchParams;finish({certificate:allowCertificates?certificates.get(q.get('subjectId')+':'+q.get('rsa')+':'+q.get('signing'))??null:null});return;
    }
    if(req.url.startsWith('/api/e2ee/signing-proof')){
      const owner=req.headers['x-qa-owner'];
      const finish=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true,data}));};
      if(req.method==='POST'){let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{const value=JSON.parse(body);if(value.operation==='challenge'){assert.equal(value.cipher.requesterId,owner);proofRows.set(value.cipher.id,{cipher:value.cipher});}else{const row=proofRows.get(value.id);assert.equal(row.cipher.subjectId,owner);row.signature=value.signature;}finish({saved:true});});return;}
      const ids=new URL(req.url,'http://qa').searchParams.getAll('id');
      finish({challenges:[...proofRows.values()].filter(row=>row.cipher.subjectId===owner&&!row.signature).map(row=>row.cipher),proofs:[...proofRows.values()].filter(row=>row.cipher.requesterId===owner&&row.signature&&ids.includes(row.cipher.id)).map(row=>({id:row.cipher.id,signature:row.signature}))});return;
    }
    let data={saved:true};
    if(req.url==='/api/auth/me')data={id:'alice'};
    else if(req.url==='/api/settings/e2e-key/bob')data={userId:'bob',publicKey:currentKey};
    else if(req.url==='/api/settings/e2e-key/backup')data={backup:null,backups:[]};
    else if(req.url==='/api/settings/e2e-key')data={publicKey:alice.publicKeyBase64};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true,data}));
  });}
}]});
console.log('starting isolated UI server');
await server.listen();
console.log('launching isolated browser');
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try {
  const url=`http://127.0.0.1:${server.httpServer.address().port}`;
  const aliceContext=await browser.newContext({viewport:{width:1280,height:900}});const page=await aliceContext.newPage();
  const errors=[];page.on('pageerror',error=>{errors.push(error.message);console.log('browser error: '+error.message);});page.on('console',message=>{if(message.type()==='error')console.log('browser console: '+message.text());});
  await page.goto(url+'/fixture');
  await page.waitForFunction(()=>Boolean(window.fixture));
  const bobContext=await browser.newContext(),bobPage=await bobContext.newPage();
  await bobPage.goto(url+'/fixture');await bobPage.waitForFunction(()=>Boolean(window.fixture));
  async function setup(p,owner,pair){await p.context().setExtraHTTPHeaders({"x-qa-owner":owner});await p.evaluate(async({owner,pair})=>{window.qaOwner=owner;window.fixture.e.setActiveE2EUserId(owner);window.own=await window.fixture.e.storeE2EIdentityFromBase64(pair);},{owner,pair});}
  await setup(page,'alice',alice);await setup(bobPage,'bob',bob);
  const wire=await page.evaluate(async bob=>{const f=window.fixture;return f.e.encryptMessageForUsers({plainText:'v3 browser message',senderPublicKeyBase64:window.own.publicKeyBase64,recipientPublicKeyBase64:bob.publicKeyBase64,v3:f.context.outgoingV3Metadata('alice',{chatType:'direct',peer:{id:'bob'}},'bob','browser-message',null,null)});},bob);
  assert.equal(await page.evaluate(w=>window.fixture.envelope.isV3CipherText(w.cipherText),wire),true);
  await bobPage.evaluate(async({alice,wire})=>{const f=window.fixture;await f.trust.observePeerKey('bob','alice',alice.publicKeyBase64);window.wire=wire;window.read=()=>f.e.decryptMessageWithPrivateKey({...wire,encryptedKey:wire.encryptedKeyForRecipient,privateKey:window.own.privateKey,expected:f.context.directV3Context('bob','alice','alice','alice','browser-message',null)});},{alice,wire});
  assert.equal(await bobPage.evaluate(async()=>{try{await window.read();return 'unexpected';}catch(e){return e.code;}}),'pending');
  const bobSecond=await bobContext.newPage();await bobSecond.goto(url+'/fixture');await bobSecond.waitForFunction(()=>Boolean(window.fixture));await setup(bobSecond,'bob',bob);
  await bobSecond.evaluate(()=>{window.v3Updates=0;window.addEventListener(window.fixture.runtime.V3_TRUST_UPDATED,()=>window.v3Updates++);window.stopV3=window.fixture.runtime.startV3ProofService('bob');});
  await bobPage.evaluate(()=>{window.stopV3=window.fixture.runtime.startV3ProofService('bob');});
  await page.evaluate(()=>{window.stopV3=window.fixture.runtime.startV3ProofService('alice');});
  // No manual sync and no websocket hints: the production workers must finish enrollment.

  await bobPage.waitForFunction(async()=>{try{return await window.read()==='v3 browser message';}catch{return false;}});
  await bobSecond.waitForFunction(()=>window.v3Updates>0);await bobSecond.close();
  assert.equal(await bobPage.evaluate(()=>window.read()),'v3 browser message');
  await bobPage.reload();await bobPage.waitForFunction(()=>Boolean(window.fixture));await setup(bobPage,'bob',bob);
  assert.equal(await bobPage.evaluate(w=>window.fixture.e.decryptMessageWithPrivateKey({...w,encryptedKey:w.encryptedKeyForRecipient,privateKey:window.own.privateKey,expected:window.fixture.context.directV3Context('bob','alice','alice','alice','browser-message',null)}),wire),'v3 browser message');
  const second=await page.context().newPage();await second.goto(url+'/fixture');await second.waitForFunction(()=>Boolean(window.fixture));await setup(second,'alice',alice);
  async function retry(p){return p.evaluate(async bob=>{const f=window.fixture;return f.e.encryptMessageForUsers({plainText:'same retry',senderPublicKeyBase64:window.own.publicKeyBase64,recipientPublicKeyBase64:bob.publicKeyBase64,v3:f.context.outgoingV3Metadata('alice',{chatType:'direct',peer:{id:'bob'}},'bob','same-tab-retry',null,null)});},bob);}
  const retries=await Promise.all([retry(page),retry(second)]);assert.deepEqual(retries[0],retries[1]);
  await second.close();await aliceContext.close();await bobContext.close();
  // A new device with an empty trust DB must recover old pending history even
  // while every sender device is offline, once a valid public certificate exists.
  const freshContext=await browser.newContext(),fresh=await freshContext.newPage();await fresh.goto(url+'/fixture');await fresh.waitForFunction(()=>Boolean(window.fixture));await setup(fresh,'bob',bob);
  await fresh.evaluate(async({alice,wire})=>{const f=window.fixture;await f.trust.observePeerKey('bob','alice',alice.publicKeyBase64);window.read=()=>f.e.decryptMessageWithPrivateKey({...wire,encryptedKey:wire.encryptedKeyForRecipient,privateKey:window.own.privateKey,expected:f.context.directV3Context('bob','alice','alice','alice','browser-message',null)});},{alice,wire});
  assert.equal(await fresh.evaluate(async()=>{try{await window.read();return 'unexpected';}catch(e){return e.code;}}),'pending');
  allowCertificates=true;await fresh.evaluate(()=>{window.stopV3=window.fixture.runtime.startV3ProofService('bob');});await fresh.waitForFunction(async()=>{try{return await window.read()==='v3 browser message';}catch{return false;}});await freshContext.close();assert.deepEqual(errors,[]);
  console.log('PASSED: production v3 encryption/decryption, RSA-possession proof through HTTP, durable binding after reload, cross-tab trust invalidation, exact same outbox across real browser tabs');
}finally{await browser.close();await server.close();}
