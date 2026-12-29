import { beforeAll, describe, expect, it } from "vitest";
import { createE2EIdentity } from "./e2e";
import { deriveAccountSigningIdentity, type V3SigningIdentity } from "./e2ee-v3-crypto";
import { answerSigningEnrollment, createSigningEnrollment, verifySigningEnrollment } from "./e2ee-v3-enrollment";

let alice: Awaited<ReturnType<typeof createE2EIdentity>>, mallory: Awaited<ReturnType<typeof createE2EIdentity>>;
let signing: V3SigningIdentity, fakeSigning: V3SigningIdentity;
beforeAll(async () => {
  [alice, mallory] = await Promise.all([createE2EIdentity(), createE2EIdentity()]);
  [signing, fakeSigning] = await Promise.all([deriveAccountSigningIdentity(alice.privateKeyBase64!, alice.publicKeyBase64), deriveAccountSigningIdentity(mallory.privateKeyBase64!, mallory.publicKeyBase64)]);
});
const request = () => createSigningEnrollment({ requesterId: "bob", subjectId: "alice", scopeId: "account:alice", subjectRsaPublicKey: alice.publicKeyBase64, subjectSigningPublicKey: signing.publicKey });
describe("v3 signing identity authenticated by the pinned RSA private key", () => {
  it("proves ownership without revealing the challenge nonce to the server", async () => {
    const { transcript, cipher } = await request();
    expect(JSON.stringify(cipher)).not.toContain(transcript.nonce);
    const proof = await answerSigningEnrollment({ cipher, ownerId: "alice", scopeId: "account:alice", rsaPublicKey: alice.publicKeyBase64, rsaPrivateKey: alice.privateKey, signing });
    expect(proof).not.toContain(transcript.nonce);
    await expect(verifySigningEnrollment(transcript, signing.publicKey, proof)).resolves.toBeUndefined();
    await expect(verifySigningEnrollment(transcript, fakeSigning.publicKey, proof)).rejects.toThrow("Не подтверждено");
  });
  it("does not let a compromised directory attach the attacker's signing key to Alice's pinned RSA key", async () => {
    const { cipher } = await createSigningEnrollment({ requesterId: "bob", subjectId: "alice", scopeId: "account:alice", subjectRsaPublicKey: alice.publicKeyBase64, subjectSigningPublicKey: fakeSigning.publicKey });
    await expect(answerSigningEnrollment({ cipher, ownerId: "alice", scopeId: "account:alice", rsaPublicKey: alice.publicKeyBase64, rsaPrivateKey: alice.privateKey, signing })).rejects.toThrow("другой ключ подписи");
    await expect(answerSigningEnrollment({ cipher, ownerId: "alice", scopeId: "account:alice", rsaPublicKey: alice.publicKeyBase64, rsaPrivateKey: mallory.privateKey, signing: fakeSigning })).rejects.toThrow();
  });
  it("rejects replay under another challenge, account, scope or expiration", async () => {
    const first = await request(), second = await request();
    const proof = await answerSigningEnrollment({ cipher: first.cipher, ownerId: "alice", scopeId: "account:alice", rsaPublicKey: alice.publicKeyBase64, rsaPrivateKey: alice.privateKey, signing });
    await expect(verifySigningEnrollment(second.transcript, signing.publicKey, proof)).rejects.toThrow();
    await expect(verifySigningEnrollment(first.transcript, signing.publicKey, proof, first.transcript.expiresAt + 1)).rejects.toThrow();
    for (const change of [{ ownerId: "mallory" }, { scopeId: "secret:other" }]) {
      await expect(answerSigningEnrollment({ cipher: first.cipher, ownerId: "alice", scopeId: "account:alice", rsaPublicKey: alice.publicKeyBase64, rsaPrivateKey: alice.privateKey, signing, ...change })).rejects.toThrow();
    }
  });
  it("does not accept proofs for a server-substituted local transcript", async () => {
    const { transcript, cipher } = await request();
    const proof = await answerSigningEnrollment({ cipher, ownerId: "alice", scopeId: "account:alice", rsaPublicKey: alice.publicKeyBase64, rsaPrivateKey: alice.privateKey, signing });
    await expect(verifySigningEnrollment({ ...transcript, requesterId: "mallory" }, signing.publicKey, proof)).rejects.toThrow();
    await expect(verifySigningEnrollment({ ...transcript, nonce: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64") }, signing.publicKey, proof)).rejects.toThrow();
  });
});
