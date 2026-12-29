"use client";
import { decodeBase64, encodeBase64, V3AuthenticationError } from "@/lib/e2ee-v3-envelope";
export type SigningCertificate = { subjectId: string; rsaPublicKey: string; signingPublicKey: string; signature: string };
export function certificateData(c: Omit<SigningCertificate, "signature">) { return new TextEncoder().encode(JSON.stringify(["eclipse:account-signing-certificate:v3",c.subjectId,c.rsaPublicKey,c.signingPublicKey])); }
export async function createSigningCertificate(subjectId:string,rsaPublicKey:string,privateKeyBase64:string,signingPublicKey:string):Promise<SigningCertificate>{
 const c={subjectId,rsaPublicKey,signingPublicKey};const key=await crypto.subtle.importKey("pkcs8",decodeBase64(privateKeyBase64),{name:"RSA-PSS",hash:"SHA-256"},false,["sign"]);
 return {...c,signature:encodeBase64(await crypto.subtle.sign({name:"RSA-PSS",saltLength:32},key,certificateData(c)))};
}
export async function verifySigningCertificate(c:SigningCertificate,subjectId:string,rsaPublicKey:string,signingPublicKey:string){
 if(c.subjectId!==subjectId||c.rsaPublicKey!==rsaPublicKey||c.signingPublicKey!==signingPublicKey)throw new V3AuthenticationError("identity","Подмена подтверждения ключа подписи");
 const key=await crypto.subtle.importKey("spki",decodeBase64(rsaPublicKey),{name:"RSA-PSS",hash:"SHA-256"},false,["verify"]);
 if(!await crypto.subtle.verify({name:"RSA-PSS",saltLength:32},key,decodeBase64(c.signature),certificateData(c)))throw new V3AuthenticationError("identity","Недействительное подтверждение ключа подписи");
}
