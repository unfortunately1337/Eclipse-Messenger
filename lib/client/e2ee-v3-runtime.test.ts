import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { createE2EIdentity, setActiveE2EUserId, storeE2EKeyPairToKeyring, encryptMessageForUsers, decryptMessageWithPrivateKey, encryptWithSharedKey, decryptWithSharedKey } from "./e2e";
import { acknowledgeV3Outgoing, localV3Identity, syncV3SigningProofs } from "./e2ee-v3-runtime";
import type { SigningCertificate } from "./e2ee-signing-certificate";
import { observePeerKey } from "./peer-key-trust";
import { bindSecretDeviceKey, createSecretDeviceKey, loadSecretDeviceIdentity, decryptSecretDeviceMessage } from "./secret-device-keys";
import { isV3CipherText, unpackV3Envelope } from "@/lib/e2ee-v3-envelope";
import { readV3Message } from "./e2ee-v3-store";
import { directV3Context, outgoingV3Metadata, sharedV3Context } from "./e2ee-v3-context";
import type { ConversationResponse } from "@/app/app/(chats)/types";
import type { SigningEnrollmentCipher } from "./e2ee-v3-enrollment";
import { createSigningEnrollment } from "./e2ee-v3-enrollment";
import { saveV3Enrollment, listV3Enrollments } from "./e2ee-v3-store";
import { decryptMessageWithRecoveryAction } from "@/app/app/(chats)/client/message-crypto";
import { buildDirectDecryptCacheKey, clearChatMemoryCaches, decryptWithTextCache } from "@/app/app/(chats)/client/chat-cache";

const server = vi.hoisted(() => ({ owner: "alice", certificatesEnabled: false, publicationCount: 0, failPublication: false, proofQueries: [] as string[][], certificates: new Map<string, SigningCertificate>(), challenges: new Map<string, { cipher: SigningEnrollmentCipher; signature?: string }>() }));
vi.mock("./http", () => ({ apiRequest: async (url: string, init?: RequestInit) => {
  if (url.startsWith("/api/e2ee/signing-certificate")) {
    if (!server.certificatesEnabled) return { certificate: null };
    if (init?.method === "POST") {
      server.publicationCount++;
      if (server.failPublication) throw Error("offline");
      const certificate = JSON.parse(init.body as string) as SigningCertificate;
      if (certificate.subjectId !== server.owner) throw Error("wrong certificate owner");
      server.certificates.set(certificate.subjectId, certificate); return { saved: true };
    }
    return { certificate: server.certificates.get(new URL(url, "https://test.local").searchParams.get("subjectId")!) ?? null };
  }
  if (init?.method === "POST") {
    const body = JSON.parse(init.body as string);
    if (body.operation === "challenge") server.challenges.set(body.cipher.id, { cipher: body.cipher });
    else { const row = server.challenges.get(body.id)!; if (row.cipher.subjectId !== server.owner) throw Error("wrong subject"); row.signature = body.signature; }
    return { saved: true };
  }
  const ids = new URL(url, "https://test.local").searchParams.getAll("id");
  server.proofQueries.push(ids);
  return { challenges: [...server.challenges.values()].filter(row => row.cipher.subjectId === server.owner && !row.signature).map(row => row.cipher),
    proofs: [...server.challenges.values()].filter(row => ids.includes(row.cipher.id) && row.cipher.requesterId === server.owner && row.signature).map(row => ({ id: row.cipher.id, signature: row.signature })) };
} }));
let alice: Awaited<ReturnType<typeof createE2EIdentity>>, bob: typeof alice;
beforeAll(async () => { [alice, bob] = await Promise.all([createE2EIdentity(), createE2EIdentity()]); });
beforeEach(() => { vi.stubGlobal("indexedDB", new IDBFactory()); server.challenges.clear(); server.certificates.clear(); server.proofQueries = []; server.certificatesEnabled = false; server.publicationCount = 0; server.failPublication = false; activate("alice"); });
afterEach(() => { clearChatMemoryCaches(); setActiveE2EUserId(null); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function activate(owner: "alice" | "bob") {
  server.owner = owner; setActiveE2EUserId(owner); const pair = owner === "alice" ? alice : bob;
  storeE2EKeyPairToKeyring({ publicKeyBase64: pair.publicKeyBase64, privateKeyBase64: pair.privateKeyBase64!, makeActive: true });
}
const conversation = () => ({ chatType: "direct", peer: { id: "bob", publicKey: bob.publicKeyBase64 } } as ConversationResponse);
async function ordinary() {
  return encryptMessageForUsers({ plainText: "signed message", senderPublicKeyBase64: alice.publicKeyBase64, recipientPublicKeyBase64: bob.publicKeyBase64,
    v3: outgoingV3Metadata("alice", conversation(), "bob", "message-123", null, null) });
}
it("authenticates historical messages on a fresh recipient device while the sender is offline", async () => {
  server.certificatesEnabled = true;
  const wire = await ordinary(), envelope = unpackV3Envelope(wire.cipherText);
  expect(server.certificates.has("alice")).toBe(true);
  activate("bob"); vi.stubGlobal("indexedDB", new IDBFactory());
  await expect(decryptMessageWithPrivateKey({ ...wire, encryptedKey: wire.encryptedKeyForRecipient, privateKey: bob.privateKey,
    expected: directV3Context("bob", "alice", "alice", "alice", envelope.messageId, null) })).resolves.toBe("signed message");
  expect(server.challenges.size).toBe(0);
});
it("polls beyond the first 32 pending senders instead of starving later chats", async () => {
  const wire = await ordinary(), envelope = unpackV3Envelope(wire.cipherText);
  activate("bob");
  await Promise.all(Array.from({ length: 35 }, async (_, index) => {
    const enrollment = await createSigningEnrollment({ requesterId: "bob", subjectId: `peer-${index}`, scopeId: "account", subjectRsaPublicKey: alice.publicKeyBase64, subjectSigningPublicKey: envelope.senderSigningPublicKey });
    await saveV3Enrollment({ ownerId: "bob", ...enrollment, rsaPublicKey: alice.publicKeyBase64, signingPublicKey: envelope.senderSigningPublicKey, lastSentAt: 0 });
  }));
  for (let cycle = 0; cycle < 5; cycle++) await syncV3SigningProofs("bob");
  expect(server.proofQueries.every(ids => ids.length <= 32)).toBe(true);
  expect(new Set(server.proofQueries.flat()).size).toBe(35);
  expect(server.challenges.size).toBe(35);
});
it("republishes certificates after cache loss and retries a failed publication", async () => {
  server.certificatesEnabled = true;
  const now = Date.now(); const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  await localV3Identity("alice", "account");
  await localV3Identity("alice", "account"); expect(server.publicationCount).toBe(1);
  server.certificates.clear(); clock.mockReturnValue(now + 5 * 60_000 + 1);
  server.failPublication = true;
  await localV3Identity("alice", "account"); expect(server.certificates.size).toBe(0);
  server.failPublication = false;
  await localV3Identity("alice", "account");
  expect(server.certificates.has("alice")).toBe(true); expect(server.publicationCount).toBe(3);
});
it("does not publish a key under a different account when certificate creation overlaps logout", async () => {
  server.certificatesEnabled = true;
  let release!: () => void, entered!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const signingStarted = new Promise<void>(resolve => { entered = resolve; });
  const original = crypto.subtle.sign.bind(crypto.subtle);
  vi.spyOn(crypto.subtle, "sign").mockImplementation(async (...args: Parameters<typeof original>) => {
    if (typeof args[0] !== "string" && args[0].name === "RSA-PSS") { entered(); await gate; }
    return original(...args);
  });
  const identity = localV3Identity("alice", "account");
  const rejected = expect(identity).rejects.toMatchObject({ code: "identity" });
  await signingStarted; activate("bob"); release(); await rejected;
  expect(server.publicationCount).toBe(0);
});
it("rejects a forged signing certificate on a fresh device without accepting its binding", async () => {
  server.certificatesEnabled = true;
  const wire = await ordinary(), envelope = unpackV3Envelope(wire.cipherText);
  server.certificates.set("alice", { ...server.certificates.get("alice")!, signature: btoa(String.fromCharCode(...new Uint8Array(256))) });
  activate("bob");
  const read = () => decryptMessageWithPrivateKey({ ...wire, encryptedKey: wire.encryptedKeyForRecipient, privateKey: bob.privateKey,
    expected: directV3Context("bob", "alice", "alice", "alice", envelope.messageId, null) });
  await expect(read()).rejects.toMatchObject({ code: "identity" });
  await expect(read()).rejects.toMatchObject({ code: "identity" });
});
it("uses v3 on the production crypto entry points and binds the signing key through RSA possession", async () => {
  const wire = await ordinary(); expect(isV3CipherText(wire.cipherText)).toBe(true);
  const e = unpackV3Envelope(wire.cipherText), expected = directV3Context("bob", "alice", "alice", "alice", e.messageId, null);
  expect(await readV3Message("alice", e.scopeId, e.messageId)).toBeNull(); // no premature acknowledgement
  await acknowledgeV3Outgoing(wire.cipherText);
  activate("bob"); await observePeerKey("bob", "alice", alice.publicKeyBase64);
  const decrypt = () => decryptMessageWithPrivateKey({ ...wire, encryptedKey: wire.encryptedKeyForRecipient, privateKey: bob.privateKey, expected });
  await expect(decrypt()).rejects.toMatchObject({ code: "pending" });
  const expiredSecret = await createSigningEnrollment({ requesterId: "bob", subjectId: "alice", scopeId: "secret:deleted", subjectRsaPublicKey: alice.publicKeyBase64, subjectSigningPublicKey: e.senderSigningPublicKey, now: Date.now() - 180_000 });
  await saveV3Enrollment({ ownerId: "bob", ...expiredSecret, rsaPublicKey: alice.publicKeyBase64, signingPublicKey: e.senderSigningPublicKey, lastSentAt: 0 });
  activate("alice"); await syncV3SigningProofs("alice");
  activate("bob"); await syncV3SigningProofs("bob");
  expect(await listV3Enrollments("bob")).toEqual([]);
  await expect(decrypt()).resolves.toBe("signed message");
  await expect(decryptMessageWithPrivateKey({ ...wire, encryptedKey: wire.encryptedKeyForRecipient, privateKey: bob.privateKey, expected: { ...expected, messageId: "another-message" } })).rejects.toMatchObject({ code: "context" });
  await expect(decryptMessageWithPrivateKey({ ...wire, encryptedKey: wire.encryptedKeyForRecipient, privateKey: bob.privateKey })).rejects.toMatchObject({ code: "context" });
  // Restoring the same RSA identity restores the same Ed25519 identity.
  activate("alice");
  await expect(decryptMessageWithPrivateKey({ ...wire, encryptedKey: wire.encryptedKeyForSender, privateKey: alice.privateKey, expected })).resolves.toBe("signed message");
});
it("recovers an older own signing/RSA identity through the existing encrypted-backup recovery path", async () => {
  const wire = await ordinary(), envelope = unpackV3Envelope(wire.cipherText), newer = await createE2EIdentity();
  setActiveE2EUserId(null); setActiveE2EUserId("alice");
  storeE2EKeyPairToKeyring({ publicKeyBase64: newer.publicKeyBase64, privateKeyBase64: newer.privateKeyBase64!, makeActive: true });
  const restore = vi.fn(async () => { storeE2EKeyPairToKeyring({ publicKeyBase64: alice.publicKeyBase64, privateKeyBase64: alice.privateKeyBase64! }); return alice; });
  const text = await decryptMessageWithRecoveryAction({ currentUserIdRef: { current: "alice" }, resolveOwnE2EInFlightRef: { current: null }, lastForcedRestoreAtRef: { current: 0 }, FORCE_RESTORE_COOLDOWN_MS: 15000, resolveAndSyncOwnE2EIdentity: restore, t: value => value }, {
    ...wire, privateKey: newer.privateKey, encryptedKey: wire.encryptedKeyForSender, expected: directV3Context("alice", "bob", "bob", "alice", envelope.messageId, null),
  });
  expect(text).toBe("signed message"); expect(restore).toHaveBeenCalledOnce();
  const changed = { ...wire, iv: btoa("wrong-iv-123") };
  await expect(decryptMessageWithRecoveryAction({ currentUserIdRef: { current: "alice" }, resolveOwnE2EInFlightRef: { current: null }, lastForcedRestoreAtRef: { current: 0 }, FORCE_RESTORE_COOLDOWN_MS: 15000, resolveAndSyncOwnE2EIdentity: restore, t: value => value }, { ...changed, privateKey: alice.privateKey, encryptedKey: wire.encryptedKeyForSender, expected: directV3Context("alice", "bob", "bob", "alice", envelope.messageId, null) })).rejects.toMatchObject({ code: "invalid" });
  expect(restore).toHaveBeenCalledOnce();
});
it("reads old encrypted history without converting or replacing its keys", async () => {
  const wire = await encryptMessageForUsers({ plainText: "old history", senderPublicKeyBase64: alice.publicKeyBase64, recipientPublicKeyBase64: bob.publicKeyBase64 });
  expect(isV3CipherText(wire.cipherText)).toBe(false); activate("bob");
  await expect(decryptMessageWithPrivateKey({ ...wire, privateKey: bob.privateKey, encryptedKey: wire.encryptedKeyForRecipient })).resolves.toBe("old history");
  await expect(decryptMessageWithPrivateKey({ ...wire, privateKey: bob.privateKey, encryptedKey: wire.encryptedKeyForRecipient, expected: directV3Context("bob", "alice", "alice", "alice", "old-message", null, "realtime") })).rejects.toMatchObject({ code: "downgrade" });
});
it("blocks downgrading a verified history message even when unsigned plaintext was cached earlier", async () => {
  const wire = await ordinary(), envelope = unpackV3Envelope(wire.cipherText);
  const legacy = await encryptMessageForUsers({ plainText: "legacy history", senderPublicKeyBase64: alice.publicKeyBase64, recipientPublicKeyBase64: bob.publicKeyBase64 });
  const expected = directV3Context("alice", "bob", "bob", "alice", envelope.messageId, null);
  const payload = { ...legacy, encryptedKey: legacy.encryptedKeyForSender, privateKey: alice.privateKey, expected };
  const read = () => decryptMessageWithPrivateKey(payload);
  const cached = () => decryptWithTextCache(buildDirectDecryptCacheKey(payload), read, expected);
  expect(await cached()).toBe("legacy history");
  await acknowledgeV3Outgoing(wire.cipherText);
  await expect(read()).rejects.toMatchObject({ code: "downgrade" });
  expect(await cached()).toContain("заменено неподписанной версией");
  await expect(decryptMessageWithPrivateKey({ ...payload, expected: { ...expected, messageId: "genuine-older-message" } })).resolves.toBe("legacy history");
});
it("blocks the same history downgrade for shared-key messages", async () => {
  const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const data = { chatType: "group", group: { id: "community" } } as ConversationResponse;
  const wire = await encryptWithSharedKey({ plainText: "signed", keyBase64: key, v3: outgoingV3Metadata("alice", data, "community", "shared-id", null, 1) });
  await acknowledgeV3Outgoing(wire.cipherText);
  const legacy = await encryptWithSharedKey({ plainText: "unsigned", keyBase64: key });
  await expect(decryptWithSharedKey({ ...legacy, keyBase64: key, expected: sharedV3Context("group", "community", "alice", 1, "shared-id", null) })).rejects.toMatchObject({ code: "downgrade" });
});
it("signs saved messages and group/channel messages while retaining legacy shared-key reads", async () => {
  const sharedKey = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  for (const kind of ["group", "channel"] as const) {
    const data = { chatType: kind, [kind]: { id: "community" } } as unknown as ConversationResponse;
    const wire = await encryptWithSharedKey({ plainText: kind, keyBase64: sharedKey, v3: outgoingV3Metadata("alice", data, kind, `message-${kind}`, "parent", 1) });
    await expect(decryptWithSharedKey({ ...wire, keyBase64: sharedKey, expected: sharedV3Context(kind, "community", "alice", 1, `message-${kind}`, "parent") })).resolves.toBe(kind);
    const legacy = await encryptWithSharedKey({ plainText: "old group", keyBase64: sharedKey });
    await expect(decryptWithSharedKey({ ...legacy, keyBase64: sharedKey })).resolves.toBe("old group");
  }
  const edited = await encryptWithSharedKey({ plainText: "authorised channel edit", keyBase64: sharedKey, v3: { ...outgoingV3Metadata("alice", { chatType: "channel", channel: { id: "community" } } as ConversationResponse, "channel", "foreign-message", null, 1), senderId: "bob", editorId: "alice", revision: 1, editedAt: new Date().toISOString() } });
  await expect(decryptWithSharedKey({ ...edited, keyBase64: sharedKey, expected: sharedV3Context("channel", "community", "bob", 1, "foreign-message", null) })).resolves.toBe("authorised channel edit");
  const data = { chatType: "saved" } as ConversationResponse;
  const wire = await encryptMessageForUsers({ plainText: "saved", senderPublicKeyBase64: alice.publicKeyBase64, recipientPublicKeyBase64: alice.publicKeyBase64, v3: outgoingV3Metadata("alice", data, "saved", "saved-message", null, null) });
  await expect(decryptMessageWithPrivateKey({ ...wire, encryptedKey: wire.encryptedKeyForSender, privateKey: alice.privateKey, expected: directV3Context("alice", "alice", "saved", "alice", "saved-message", null) })).resolves.toBe("saved");
});
it("adds secret signing keys without replacing nonextractable RSA device keys", async () => {
  const own = await createSecretDeviceKey("alice"), peer = await createSecretDeviceKey("bob");
  const ownInfo = { version: 2, ownKeyId: own.deviceKeyId, ownPublicKey: own.devicePublicKey }, peerInfo = { version: 2, ownKeyId: peer.deviceKeyId, ownPublicKey: peer.devicePublicKey };
  await bindSecretDeviceKey("alice", "secret-chat", ownInfo, peer.devicePublicKey);
  await bindSecretDeviceKey("bob", "secret-chat", peerInfo, own.devicePublicKey);
  const data = { chatType: "direct", peer: { id: "bob" } } as ConversationResponse;
  const wire = await encryptMessageForUsers({ plainText: "secret v3", senderPublicKeyBase64: own.devicePublicKey, recipientPublicKeyBase64: peer.devicePublicKey, v3: outgoingV3Metadata("alice", data, "secret-secret-chat", "secret-message", null, null) });
  const expected = directV3Context("bob", "alice", "secret-secret-chat", "alice", "secret-message", null);
  activate("bob");
  const read = () => decryptSecretDeviceMessage("bob", { ...wire, encryptedKey: `secret:v2:${peer.deviceKeyId}:${wire.encryptedKeyForRecipient}`, expected });
  await expect(read()).rejects.toMatchObject({ code: "pending" });
  activate("alice"); await syncV3SigningProofs("alice"); activate("bob"); await syncV3SigningProofs("bob");
  await expect(read()).resolves.toBe("secret v3");
  expect((await loadSecretDeviceIdentity("bob", peerInfo)).privateKey.extractable).toBe(false);
});
