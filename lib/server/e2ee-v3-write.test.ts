import { beforeAll, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { createE2EIdentity } from "@/lib/client/e2e";
import { deriveAccountSigningIdentity, encryptV3Direct, type V3MessageMetadata } from "@/lib/client/e2ee-v3-crypto";
import { directV3Scope, packV3Envelope, unpackV3Envelope, type V3ExpectedContext } from "@/lib/e2ee-v3-envelope";
import { validateV3Write } from "./e2ee-v3-write";
let alice: Awaited<ReturnType<typeof createE2EIdentity>>, bob: typeof alice, signing: Awaited<ReturnType<typeof deriveAccountSigningIdentity>>;
const metadata: V3MessageMetadata = { kind: "direct", scopeId: directV3Scope("alice", "bob"), senderId: "alice", recipientId: "bob", messageId: "message-123", revision: 0, sentAt: "2026-11-22T00:00:00.000Z", editedAt: null, replyToMessageId: null, keyVersion: null };
const expected: V3ExpectedContext & { actorId: string; recipientId: string } = { ...metadata, actorId: "alice", recipientId: "bob", purpose: "realtime" };
beforeAll(async () => { [alice, bob] = await Promise.all([createE2EIdentity(), createE2EIdentity()]); signing = await deriveAccountSigningIdentity(alice.privateKeyBase64!, alice.publicKeyBase64); });
const encrypt = (changes: Partial<V3MessageMetadata> = {}) => encryptV3Direct({ plainText: "hello", metadata: { ...metadata, ...changes }, rsaPublicKey: alice.publicKeyBase64, recipientPublicKey: bob.publicKeyBase64, signing });
it("accepts a browser-produced signature and rejects altered ciphertext, actor, route, reply and wrapped keys", async () => {
  const wire = await encrypt(); expect(validateV3Write(wire, expected)?.version).toBe(3);
  const envelope = unpackV3Envelope(wire.cipherText);
  for (const patch of [{ senderId: "attacker" }, { scopeId: "other-chat" }, { replyToMessageId: "other-message" }, { cipherText: btoa("tampered authenticated data") }]) {
    expect(() => validateV3Write({ ...wire, cipherText: packV3Envelope({ ...envelope, ...patch }) }, expected)).toThrow();
  }
  expect(() => validateV3Write(wire, { ...expected, actorId: "attacker" })).toThrow();
  expect(() => validateV3Write({ ...wire, encryptedKeyForRecipient: wire.encryptedKeyForSender }, expected)).toThrow();
});
it("links edits to the previous signature, accepts legacy-to-v3 edits and blocks downgrade or a stale edit", async () => {
  const wire = await encrypt(), original = unpackV3Envelope(wire.cipherText);
  const prior = { cipherText: wire.cipherText, createdAt: new Date(), replyToMessageId: null };
  const edit = await encrypt({ revision: 1, editedAt: "2026-11-22T00:01:00.000Z", previousSignatureHash: createHash("sha256").update(original.signature).digest("hex") });
  expect(validateV3Write(edit, { ...expected, edit: true }, prior)?.revision).toBe(1);
  expect(() => validateV3Write({ cipherText: btoa("legacy body"), iv: wire.iv }, { ...expected, edit: true }, prior)).toThrow("старым форматом");
  expect(() => validateV3Write(edit, { ...expected, edit: true }, { ...prior, cipherText: edit.cipherText })).toThrow("другом устройстве");
  const upgraded = await encrypt({ revision: 1, editedAt: "2026-11-22T00:01:00.000Z", previousSignatureHash: null });
  expect(validateV3Write(upgraded, { ...expected, edit: true }, { cipherText: btoa("old body"), createdAt: new Date(metadata.sentAt), replyToMessageId: null })?.version).toBe(3);
});
