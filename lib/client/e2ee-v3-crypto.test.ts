import { beforeAll, describe, expect, it } from "vitest";
import { createE2EIdentity } from "./e2e";
import { deriveAccountSigningIdentity, encryptV3Direct, decryptV3Direct, encryptV3Shared, decryptV3Shared, type V3SigningIdentity, type V3MessageMetadata } from "./e2ee-v3-crypto";
import { directV3Scope, packV3Envelope, unpackV3Envelope, type V3ExpectedContext, type V3Envelope } from "@/lib/e2ee-v3-envelope";

let alice: Awaited<ReturnType<typeof createE2EIdentity>>, bob: Awaited<ReturnType<typeof createE2EIdentity>>, signing: V3SigningIdentity;
let wire: Awaited<ReturnType<typeof encryptV3Direct>>;
const metadata: V3MessageMetadata = { kind: "direct", scopeId: directV3Scope("alice", "bob"), senderId: "alice", recipientId: "bob", messageId: "client-message", revision: 0, sentAt: "2026-11-22T12:00:00.000Z", editedAt: null, replyToMessageId: null, keyVersion: null };
const expected: V3ExpectedContext = { ...metadata, purpose: "history" };
const authenticateSigner = async (envelope: V3Envelope) => {
  if (envelope.senderSigningPublicKey !== signing.publicKey || envelope.senderRsaPublicKey !== alice.publicKeyBase64) throw new Error("Untrusted sender");
};
beforeAll(async () => {
  [alice, bob] = await Promise.all([createE2EIdentity(), createE2EIdentity()]);
  signing = await deriveAccountSigningIdentity(alice.privateKeyBase64!, alice.publicKeyBase64);
  wire = await encryptV3Direct({ plainText: "signed message", metadata, rsaPublicKey: alice.publicKeyBase64, signing, recipientPublicKey: bob.publicKeyBase64 });
});
describe("authenticated message protocol v3", () => {
  it("reproduces the signing identity on a restored device without changing RSA keys or backups", async () => {
    const restored = await deriveAccountSigningIdentity(alice.privateKeyBase64!, alice.publicKeyBase64);
    expect(restored.publicKey).toBe(signing.publicKey); expect(restored.fingerprint).toBe(signing.fingerprint);
    expect(restored.privateKey.extractable).toBe(false);
    await expect(deriveAccountSigningIdentity(bob.privateKeyBase64!, alice.publicKeyBase64)).rejects.toThrow("не соответствуют");
  });
  it("decrypts both sender and recipient copies of the complete signed envelope", async () => {
    for (const [ownerId, privateKey, encryptedKey] of [["alice", alice.privateKey, wire.encryptedKeyForSender], ["bob", bob.privateKey, wire.encryptedKeyForRecipient]] as const) {
      expect(await decryptV3Direct({ ...wire, expected, authenticateSigner, ownerId, privateKey, encryptedKey })).toBe("signed message");
    }
  });
  it("binds every header and ciphertext field to the sender signature", async () => {
    const original = unpackV3Envelope(wire.cipherText);
    const changes = {
      scopeId: "other-chat", senderId: "mallory", recipientId: "mallory", messageId: "other-message", revision: 1,
      replyToMessageId: "invented-reply", sentAt: "2026-11-21T12:00:00.000Z", editedAt: "2026-11-22T12:01:00.000Z", senderSigningPublicKey: (await deriveAccountSigningIdentity(bob.privateKeyBase64!, bob.publicKeyBase64)).publicKey,
      encryptedKeyForRecipient: wire.encryptedKeyForSender,
      encryptedKeyForSender: wire.encryptedKeyForRecipient,
      cipherText: (original.cipherText[0] === "A" ? "B" : "A") + original.cipherText.slice(1),
    };
    for (const [field, value] of Object.entries(changes)) {
      const changed = packV3Envelope({ ...original, [field]: value });
      await expect(decryptV3Direct({ ...wire, cipherText: changed, expected, authenticateSigner, ownerId: "bob", privateKey: bob.privateKey, encryptedKey: wire.encryptedKeyForRecipient })).rejects.toThrow();
    }
  });
  it("rejects a server-rewrapped recipient key without changing the ciphertext", async () => {
    await expect(decryptV3Direct({ ...wire, expected, authenticateSigner, ownerId: "bob", privateKey: bob.privateKey, encryptedKey: wire.encryptedKeyForSender })).rejects.toThrow("RSA-конверт");
  });
  it("does not treat an otherwise valid signature as proof of a trusted signer", async () => {
    await expect(decryptV3Direct({ ...wire, expected, authenticateSigner: async () => { throw new Error("Untrusted signing key"); }, ownerId: "bob", privateKey: bob.privateKey, encryptedKey: wire.encryptedKeyForRecipient })).rejects.toThrow("Untrusted signing key");
  });
  it("rejects a valid message replayed under another conversation, author or message ID", async () => {
    for (const change of [{ scopeId: "other" }, { senderId: "mallory" }, { messageId: "replayed-id" }]) {
      await expect(decryptV3Direct({ ...wire, expected: { ...expected, ...change }, authenticateSigner, ownerId: "bob", privateKey: bob.privateKey, encryptedKey: wire.encryptedKeyForRecipient })).rejects.toThrow("другому чату");
    }
  });
  it("signs group messages per author, so merely holding the group AES key is insufficient", async () => {
    const sharedKey = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
    const group: V3MessageMetadata = { ...metadata, kind: "group", scopeId: "group:example", recipientId: null, keyVersion: 7 };
    const encrypted = await encryptV3Shared({ plainText: "group message", metadata: group, rsaPublicKey: alice.publicKeyBase64, signing, sharedKey });
    const context: V3ExpectedContext = { ...group, purpose: "realtime" };
    expect(await decryptV3Shared({ ...encrypted, expected: context, authenticateSigner, sharedKey })).toBe("group message");
    const tampered = unpackV3Envelope(encrypted.cipherText); tampered.senderId = "bob";
    await expect(decryptV3Shared({ ...encrypted, cipherText: packV3Envelope(tampered), expected: { ...context, senderId: "bob" }, authenticateSigner, sharedKey })).rejects.toThrow("Подпись");
  });
});
