import {it,expect,vi,beforeEach} from "vitest";
import {NextRequest} from "next/server";
import {createHash} from "node:crypto";
import {createE2EIdentity} from "@/lib/client/e2e";
import {createSigningCertificate} from "@/lib/client/e2ee-signing-certificate";
type CertificateRow={userId:string;rsaPublicKey:string;signingPublicKey:string;signature:string};
const state=vi.hoisted(()=>({values:new Map<string,string>(),rows:new Map<string,CertificateRow>()}));
vi.mock("@/lib/server/auth",()=>({requireUserFromRequest:async()=>({user:{id:"alice"}})}));
vi.mock("@/lib/server/csrf",()=>({verifyCsrf:()=>{},ensureCsrfCookie:()=>{}}));
vi.mock("@/lib/server/rate-limit",()=>({enforceRateLimit:async()=>{}}));
vi.mock("@/lib/server/redis",()=>({redis:{set:async(k:string,v:string)=>state.values.set(k,v),get:async(k:string)=>state.values.get(k)??null}}));
vi.mock("@/lib/server/prisma",()=>({prisma:{e2EESigningCertificate:{
 findUnique:async({where}:{where:unknown})=>state.rows.get(JSON.stringify(where))??null,
 upsert:async({where,create}:{where:unknown;create:CertificateRow})=>state.rows.set(JSON.stringify(where),create),
}}}));
import {GET,POST} from "./route";
beforeEach(()=>{state.values.clear();state.rows.clear();});
it("persists RSA-authenticated certificates for history and rejects forged certificates",async()=>{
 const a=await createE2EIdentity(),b=await createE2EIdentity();const signing=Buffer.alloc(32,7).toString("base64");
 const c=await createSigningCertificate("alice",a.publicKeyBase64,a.privateKeyBase64!,signing);
 const post=(body:unknown)=>POST(new NextRequest("https://eclpse.ru/api/e2ee/signing-certificate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}));
 expect((await post(c)).status).toBe(200);
 const hash=(s:string)=>createHash("sha256").update(Buffer.from(s,"base64")).digest("hex");const query=new URLSearchParams({subjectId:"alice",rsa:hash(c.rsaPublicKey),signing:hash(c.signingPublicKey)});
 expect((await (await GET(new NextRequest("https://eclpse.ru/api/e2ee/signing-certificate?"+query))).json()).data.certificate).toEqual(c);
 expect((await post({...c,subjectId:"bob"})).status).toBe(403);
 const forged=await createSigningCertificate("alice",a.publicKeyBase64,b.privateKeyBase64!,signing);expect((await post(forged)).status).toBe(403);expect(state.rows.size).toBe(1);
 state.values.clear();
 expect((await (await GET(new NextRequest("https://eclpse.ru/api/e2ee/signing-certificate?"+query))).json()).data.certificate).toEqual(c);
});
