import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { createE2EIdentity, setActiveE2EUserId } from "./e2e";
import { deriveAccountSigningIdentity, encryptV3Direct, type V3SigningIdentity, type V3MessageMetadata } from "./e2ee-v3-crypto";
import { directV3Scope, unpackV3Envelope } from "@/lib/e2ee-v3-envelope";
import { allocateV3EditRevision, establishV3Binding, exportV3Trust, importV3Trust, readV3Binding, registerVerifiedV3Message, requireV3ForNewMessage, sealV3Outbox } from "./e2ee-v3-store";
import { observePeerKey, publicKeyFingerprint } from "./peer-key-trust";

let alice: Awaited<ReturnType<typeof createE2EIdentity>>, bob: Awaited<ReturnType<typeof createE2EIdentity>>, signing: V3SigningIdentity;
const metadata: V3MessageMetadata = { kind: "direct", scopeId: directV3Scope("alice", "bob"), senderId: "bob", recipientId: "alice", messageId: "message-123", revision: 0, sentAt: "2026-11-22T12:00:00.000Z", editedAt: null, replyToMessageId: null, keyVersion: null };
beforeAll(async () => {
  [alice, bob] = await Promise.all([createE2EIdentity(), createE2EIdentity()]);
  signing = await deriveAccountSigningIdentity(bob.privateKeyBase64!, bob.publicKeyBase64);
});
beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  const data = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) });
  setActiveE2EUserId("alice");
});
afterEach(() => { setActiveE2EUserId(null); vi.unstubAllGlobals(); });
async function encrypted(text = "hello", revision = 0) {
  const wire = await encryptV3Direct({ plainText: text, metadata: { ...metadata, revision }, rsaPublicKey: bob.publicKeyBase64, signing, recipientPublicKey: alice.publicKeyBase64 });
  return { ...wire, envelope: unpackV3Envelope(wire.cipherText) };
}
describe("durable v3 protocol policy", () => {
  it("keeps one exact sealed envelope across concurrent retries instead of signing two conflicting bodies", async () => {
    const [first, second] = await Promise.all([sealV3Outbox("alice", "same-content", () => encrypted()), sealV3Outbox("alice", "same-content", () => encrypted())]);
    expect(first.wire).toEqual(second.wire);
    await expect(sealV3Outbox("alice", "other-content", () => encrypted("changed"))).rejects.toMatchObject({ code: "replay" });
  });
  it("blocks conflicting signatures at the same revision and rollback after a higher edit", async () => {
    const first = await encrypted(), fork = await encrypted("fork"), edited = await encrypted("edited", 1);
    const expected = { ...metadata, purpose: "realtime" as const };
    await registerVerifiedV3Message("alice", first.envelope, expected);
    await registerVerifiedV3Message("alice", first.envelope, expected);
    await expect(registerVerifiedV3Message("alice", fork.envelope, expected)).rejects.toMatchObject({ code: "replay" });
    await registerVerifiedV3Message("alice", edited.envelope, expected);
    await expect(registerVerifiedV3Message("alice", first.envelope, { ...expected, purpose: "history" })).rejects.toMatchObject({ code: "replay" });
  });
  it("allocates distinct local edit revisions across tabs", async () => {
    expect((await Promise.all([allocateV3EditRevision("alice", metadata.scopeId, metadata.messageId), allocateV3EditRevision("alice", metadata.scopeId, metadata.messageId)])).sort()).toEqual([1, 2]);
  });
  it("does not silently accept unsigned new messages while allowing explicitly identified legacy history", async () => {
    await expect(requireV3ForNewMessage("alice", { ...metadata, purpose: "realtime" }, false)).rejects.toMatchObject({ code: "downgrade" });
    await expect(requireV3ForNewMessage("alice", { ...metadata, purpose: "history" }, false)).resolves.toBeUndefined();
  });
  it("rejects another signing key under an established RSA binding", async () => {
    const rsaFingerprint = (await publicKeyFingerprint(bob.publicKeyBase64)).fingerprint;
    const binding = { ownerId: "alice", subjectId: "bob", scopeId: "account", rsaFingerprint, signingPublicKey: signing.publicKey, signingFingerprint: signing.fingerprint, source: "rsa-possession" as const };
    await establishV3Binding(binding);
    await expect(establishV3Binding({ ...binding, signingFingerprint: "0".repeat(64) })).rejects.toMatchObject({ code: "identity" });
    expect((await readV3Binding("alice", "bob", "account", rsaFingerprint))?.signingPublicKey).toBe(signing.publicKey);
  });
  it("restores verified bindings and anti-rollback state from a trusted transfer", async () => {
    const peer = await observePeerKey("alice", "bob", bob.publicKeyBase64);
    await establishV3Binding({ ownerId: "alice", subjectId: "bob", scopeId: "account", rsaFingerprint: peer.fingerprint, signingPublicKey: signing.publicKey, signingFingerprint: signing.fingerprint, source: "rsa-possession" });
    const first = await encrypted(), edited = await encrypted("edited", 1), expected = { ...metadata, purpose: "history" as const };
    await registerVerifiedV3Message("alice", edited.envelope, expected);
    const snapshot = await exportV3Trust("alice");
    expect(snapshot.messages[0].header).not.toHaveProperty("cipherText");
    // Delete only the new v3 DB; RSA pins are separately retained.
    await new Promise<void>((resolve, reject) => { const request = indexedDB.deleteDatabase("EclipseV3Trust"); request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); });
    await expect(sealV3Outbox("alice", "same-content", () => encrypted())).rejects.toMatchObject({ code: "pending" });
    await importV3Trust("alice", snapshot);
    await expect(registerVerifiedV3Message("alice", first.envelope, expected)).rejects.toMatchObject({ code: "replay" });
    expect((await readV3Binding("alice", "bob", "account", peer.fingerprint))?.signingPublicKey).toBe(signing.publicKey);
  });
  it("does not submit a stale account's prepared message after an account switch", async () => {
    const prepared = await encrypted();
    await expect(sealV3Outbox("alice", "content", async () => { setActiveE2EUserId("other"); return prepared; })).rejects.toMatchObject({ code: "identity" });
  });
});
