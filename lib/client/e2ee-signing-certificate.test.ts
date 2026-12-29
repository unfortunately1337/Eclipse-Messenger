import { it, expect } from "vitest";
import { createE2EIdentity } from "./e2e";
import { deriveAccountSigningIdentity } from "./e2ee-v3-crypto";
import { createSigningCertificate, verifySigningCertificate } from "./e2ee-signing-certificate";
it("authenticates a restored account signing key offline and rejects server substitution", async()=>{
 const alice=await createE2EIdentity(),mallory=await createE2EIdentity();
 const signing=await deriveAccountSigningIdentity(alice.privateKeyBase64!,alice.publicKeyBase64);
 const c=await createSigningCertificate("alice",alice.publicKeyBase64,alice.privateKeyBase64!,signing.publicKey);
 await expect(verifySigningCertificate(JSON.parse(JSON.stringify(c)),"alice",alice.publicKeyBase64,signing.publicKey)).resolves.toBeUndefined();
 await expect(verifySigningCertificate({...c,subjectId:"mallory"},"alice",alice.publicKeyBase64,signing.publicKey)).rejects.toThrow();
 const forged=await createSigningCertificate("alice",alice.publicKeyBase64,mallory.privateKeyBase64!,signing.publicKey);
 await expect(verifySigningCertificate(forged,"alice",alice.publicKeyBase64,signing.publicKey)).rejects.toThrow();
 await expect(verifySigningCertificate({...c,signingPublicKey:c.signingPublicKey.slice(1)+"A"},"alice",alice.publicKeyBase64,signing.publicKey)).rejects.toThrow();
});
