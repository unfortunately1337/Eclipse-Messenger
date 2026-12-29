"use client";

import { apiRequest } from "./http";
import { getActiveE2EUserId, getE2EScopeGeneration, loadStoredE2EIdentity, loadStoredE2EKeyPairs } from "./e2e";
import { canonicalRsaPublicKey, deriveAccountSigningIdentity, fingerprintBytes, decryptV3Direct, decryptV3Shared, encryptV3Direct, encryptV3Shared, type V3MessageMetadata } from "./e2ee-v3-crypto";
import { createSigningEnrollment, answerSigningEnrollment, verifySigningEnrollment, type SigningEnrollmentCipher } from "./e2ee-v3-enrollment";
import { captureV3Account, establishV3Binding, readV3Binding, readV3Message, readV3Enrollment, removeV3Enrollment, saveV3Enrollment, listV3Enrollments, registerVerifiedV3Message, sealV3Outbox } from "./e2ee-v3-store";
import { observePeerKey, readPeerTrust } from "./peer-key-trust";
import { loadSecretV3Identity } from "./secret-device-keys";
import { decodeBase64, isV3CipherText, unpackV3Envelope, V3AuthenticationError, V3KeyUnavailableError, type V3Envelope, type V3ExpectedContext } from "@/lib/e2ee-v3-envelope";

import { createSigningCertificate, verifySigningCertificate, type SigningCertificate } from "./e2ee-signing-certificate";
const publishedCertificates = new Map<string, { task: Promise<void>; expiresAt: number }>();
const CERTIFICATE_REFRESH_MS = 5 * 60_000;
const PROOF_REQUEST_TIMEOUT_MS = 8_000;

export const V3_TRUST_UPDATED = "eclipse:v3-trust-updated";
let trustChannel: BroadcastChannel | null = null;
function notifyTrustUpdated(ownerId: string) {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(V3_TRUST_UPDATED));
  trustChannel?.postMessage({ type: "invalidate", ownerId });
}
const signingIdentities = new Map<string, ReturnType<typeof deriveAccountSigningIdentity>>();
async function accountIdentity(rsaFingerprint?: string) {
  const ownerId = getActiveE2EUserId() ?? "", check = captureV3Account(ownerId);
  const active = rsaFingerprint ? null : await loadStoredE2EIdentity();
  check();
  const pairs = loadStoredE2EKeyPairs().sort((a, b) => Number(b.publicKeyBase64 === active?.publicKeyBase64) - Number(a.publicKeyBase64 === active?.publicKeyBase64));
  for (const pair of pairs) {
    if (rsaFingerprint && (await canonicalRsaPublicKey(pair.publicKeyBase64)).fingerprint !== rsaFingerprint) continue;
    check();
    const cacheKey = `${getE2EScopeGeneration()}:${ownerId}:${pair.publicKeyBase64}`;
    let signing = signingIdentities.get(cacheKey);
    if (!signing) {
      signing = deriveAccountSigningIdentity(pair.privateKeyBase64, pair.publicKeyBase64);
      signingIdentities.set(cacheKey, signing); signing.catch(() => signingIdentities.delete(cacheKey));
    }
    if (ownerId) {
      let publish = publishedCertificates.get(cacheKey);
      if (!publish || publish.expiresAt <= Date.now()) {
        const task = (async () => {
          const identity = await signing!; check();
          const certificate = await createSigningCertificate(ownerId, pair.publicKeyBase64, pair.privateKeyBase64, identity.publicKey); check();
          await apiRequest("/api/e2ee/signing-certificate", { method: "POST", body: JSON.stringify(certificate), timeoutMs: PROOF_REQUEST_TIMEOUT_MS }); check();
        })();
        publish = { task, expiresAt: Date.now() + CERTIFICATE_REFRESH_MS };
        publishedCertificates.set(cacheKey, publish);
        task.catch(() => { if (publishedCertificates.get(cacheKey)?.task === task) publishedCertificates.delete(cacheKey); });
      }
      // Older deployments can still complete the encrypted challenge protocol.
      await publish.task.catch(() => {}); check();
    }
    const privateKey = await crypto.subtle.importKey("pkcs8", decodeBase64(pair.privateKeyBase64), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["decrypt"]);
    return { publicKeyBase64: pair.publicKeyBase64, privateKey, signing: await signing };
  }
  throw new V3KeyUnavailableError("Ключ отправителя отсутствует на этом устройстве");
}
export async function localV3Identity(ownerId: string, scopeId: string, rsaFingerprint?: string) {
  const check = captureV3Account(ownerId);
  const identity = scopeId.startsWith("secret:") ? await loadSecretV3Identity(ownerId, scopeId.slice(7)).then(row => ({ publicKeyBase64: row.publicKeyBase64, privateKey: row.privateKey, signing: row.signing })) : await accountIdentity(rsaFingerprint);
  check(); return identity;
}
let proofCycle: Promise<void> | null = null;
let proofAgain = false;
const sentChallenges = new Map<string, number>();
const enrollmentTasks = new Map<string, { expiresAt: number; task: Promise<void> }>();
let batchEpoch = -1;
const batchOffsets = new Map<string, number>();
function enrollmentBatch<T>(ownerId: string, phase: string, rows: T[], limit: number): T[] {
  const epoch = getE2EScopeGeneration();
  if (batchEpoch !== epoch) { batchOffsets.clear(); batchEpoch = epoch; }
  if (!rows.length) return [];
  const key = `${ownerId}:${phase}`, offset = (batchOffsets.get(key) ?? 0) % rows.length;
  const count = Math.min(limit, rows.length);
  batchOffsets.set(key, (offset + count) % rows.length);
  return Array.from({ length: count }, (_, index) => rows[(offset + index) % rows.length]);
}
export async function syncV3SigningProofs(ownerId: string) {
  if (proofCycle) { proofAgain = true; return proofCycle; }
  const check = captureV3Account(ownerId);
  proofCycle = (async () => {
    // Publish every recovered account identity, including old history keys.
    await Promise.all(loadStoredE2EKeyPairs().slice(0, 16).map(async pair => {
      try { await localV3Identity(ownerId, "account", (await canonicalRsaPublicKey(pair.publicKeyBase64)).fingerprint); } catch { check(); }
    }));
    const all = await listV3Enrollments(ownerId);
    for (const row of all.filter(item => item.transcript.scopeId.startsWith("secret:"))) {
      try { await loadSecretV3Identity(ownerId, row.transcript.scopeId.slice(7)); }
      catch { check(); await removeV3Enrollment(ownerId, row); all.splice(all.indexOf(row), 1); }
    }
    await Promise.all(enrollmentBatch(ownerId, "certificates", all.filter(item => item.transcript.scopeId === "account"), 16).map(async row => {
      try {
        const t = row.transcript;
        const result = await apiRequest<{ certificate?: SigningCertificate }>("/api/e2ee/signing-certificate?" + new URLSearchParams({ subjectId: t.subjectId, rsa: t.rsaFingerprint, signing: t.signingFingerprint }), { cache: "no-store", timeoutMs: PROOF_REQUEST_TIMEOUT_MS });
        check(); if (!result.certificate) return;
        await verifySigningCertificate(result.certificate, t.subjectId, row.rsaPublicKey, row.signingPublicKey); check();
        await establishV3Binding({ ownerId, subjectId: t.subjectId, scopeId: "account", rsaFingerprint: t.rsaFingerprint, signingFingerprint: t.signingFingerprint, signingPublicKey: row.signingPublicKey, source: "rsa-possession" });
        const index = all.indexOf(row); if (index !== -1) all.splice(index, 1); notifyTrustUpdated(ownerId);
      } catch { check(); }
    }));
    // An offline sender may return after the nonce expires. Renew the encrypted
    // challenge from local state; never accept an expired server proof.
    for (const expired of all.filter(row => row.transcript.expiresAt <= Date.now()).slice(0, 3)) {
      const enrollment = await createSigningEnrollment({ requesterId: ownerId, subjectId: expired.transcript.subjectId, scopeId: expired.transcript.scopeId, subjectRsaPublicKey: expired.rsaPublicKey, subjectSigningPublicKey: expired.signingPublicKey });
      check(); const row = await saveV3Enrollment({ ...expired, ...enrollment, lastSentAt: Date.now() });
      try { await apiRequest("/api/e2ee/signing-proof", { method: "POST", body: JSON.stringify({ operation: "challenge", cipher: row.cipher }), timeoutMs: PROOF_REQUEST_TIMEOUT_MS }); } catch { check(); }
    }
    const allPending = (await listV3Enrollments(ownerId)).filter(row => row.transcript.expiresAt > Date.now());
    const pending = enrollmentBatch(ownerId, "proofs", allPending, 32);
    const toSend = allPending.filter(item => Date.now() - (sentChallenges.get(item.cipher.id) ?? 0) >= 20_000)
      .sort((a, b) => (sentChallenges.get(a.cipher.id) ?? 0) - (sentChallenges.get(b.cipher.id) ?? 0)).slice(0, 8);
    await Promise.all(toSend.map(async row => {
      try { check(); await apiRequest("/api/e2ee/signing-proof", { method: "POST", body: JSON.stringify({ operation: "challenge", cipher: row.cipher }), timeoutMs: PROOF_REQUEST_TIMEOUT_MS }); check(); sentChallenges.set(row.cipher.id, Date.now()); }
      catch { check(); /* Retain the local challenge for reconnect/retry. */ }
    }));
    check();
    const query = new URLSearchParams(); pending.forEach(row => query.append("id", row.transcript.id));
    const response = await apiRequest<{ challenges: SigningEnrollmentCipher[]; proofs: Array<{ id: string; signature: string | null }> }>(`/api/e2ee/signing-proof?${query}`, { cache: "no-store", timeoutMs: PROOF_REQUEST_TIMEOUT_MS });
    check();
    for (const cipher of response.challenges.slice(0, 16)) {
      try {
        const own = await localV3Identity(ownerId, cipher.scopeId, cipher.rsaFingerprint);
        const signature = await answerSigningEnrollment({ cipher, ownerId, scopeId: cipher.scopeId, rsaPublicKey: own.publicKeyBase64, rsaPrivateKey: own.privateKey, signing: own.signing });
        check(); await apiRequest("/api/e2ee/signing-proof", { method: "POST", body: JSON.stringify({ operation: "answer", id: cipher.id, signature }), timeoutMs: PROOF_REQUEST_TIMEOUT_MS });
      } catch { /* Never answer for a different identity, expired secret or unknown device. */ }
    }
    for (const proof of response.proofs) {
      const row = pending.find(item => item.transcript.id === proof.id);
      if (!row || !proof.signature) continue;
      try { await verifySigningEnrollment(row.transcript, row.signingPublicKey, proof.signature); } catch { check(); continue; } check();
      await establishV3Binding({ ownerId, subjectId: row.transcript.subjectId, scopeId: row.transcript.scopeId, rsaFingerprint: row.transcript.rsaFingerprint, signingFingerprint: row.transcript.signingFingerprint, signingPublicKey: row.signingPublicKey, source: "rsa-possession" });
      notifyTrustUpdated(ownerId);
    }
  })().finally(() => {
    proofCycle = null;
    if (proofAgain) { proofAgain = false; const current = getActiveE2EUserId(); if (current) queueMicrotask(() => { void syncV3SigningProofs(current).catch(() => {}); }); }
  });
  return proofCycle;
}
export function startV3ProofService(ownerId: string) {
  let stopped = false;
  const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("eclipse:v3-trust") : null;
  trustChannel = channel;
  if (channel) channel.onmessage = event => { if (!stopped && event.data?.type === "invalidate" && event.data?.ownerId === ownerId && getActiveE2EUserId() === ownerId) window.dispatchEvent(new Event(V3_TRUST_UPDATED)); };
  const tick = () => { if (!stopped && getActiveE2EUserId() === ownerId) void syncV3SigningProofs(ownerId).catch(() => {}); };
  // The proof worker owns its wakeups. It must also run while no chat is open
  // and recover when a websocket hint is lost or the app resumes on mobile.
  const onRealtime = (event: Event) => { const detail = (event as CustomEvent).detail; if (detail?.userId === ownerId && detail?.name === "identity:signing-proof") tick(); };
  tick(); const timer = window.setInterval(() => { if (!document.hidden) tick(); }, 5_000);
  window.addEventListener("eclipse:realtime-event", onRealtime);
  window.addEventListener("online", tick);
  document.addEventListener("visibilitychange", tick);
  window.addEventListener("focus", tick); window.addEventListener("eclipse:v3-proof-request", tick);
  return () => { stopped = true; window.clearInterval(timer); window.removeEventListener("eclipse:realtime-event", onRealtime); window.removeEventListener("online", tick); document.removeEventListener("visibilitychange", tick); window.removeEventListener("focus", tick); window.removeEventListener("eclipse:v3-proof-request", tick); channel?.close(); if (trustChannel === channel) trustChannel = null; signingIdentities.clear(); publishedCertificates.clear(); enrollmentTasks.clear(); sentChallenges.clear(); };
}
async function authenticateSigner(ownerId: string, envelope: V3Envelope, expected: V3ExpectedContext) {
  const check = captureV3Account(ownerId), scopeId = envelope.kind === "secret" ? envelope.scopeId : "account";
  const subjectId = envelope.editorId ?? envelope.senderId;
  if (subjectId === ownerId) {
    const own = await localV3Identity(ownerId, scopeId, envelope.senderRsaFingerprint);
    if (own.publicKeyBase64 !== envelope.senderRsaPublicKey || own.signing.publicKey !== envelope.senderSigningPublicKey) throw new V3AuthenticationError("identity", "Подпись не соответствует вашим локальным ключам");
    return;
  }
  if (envelope.kind === "secret") {
    const own = await loadSecretV3Identity(ownerId, scopeId.slice(7));
    if (own.peerPublicKey !== envelope.senderRsaPublicKey) throw new V3AuthenticationError("identity", "Ключ устройства собеседника изменился");
  } else {
    let peer = await readPeerTrust(ownerId, subjectId);
    if (!peer) peer = await observePeerKey(ownerId, subjectId, envelope.senderRsaPublicKey);
    const allowed = expected.purpose === "history" ? [peer, ...(peer.previousKeys ?? [])] : peer.pending ? [] : [peer];
    if (!allowed.some(key => key.fingerprint === envelope.senderRsaFingerprint)) throw new V3AuthenticationError("identity", "RSA-ключ отправителя отличается от доверенного");
  }
  const binding = await readV3Binding(ownerId, subjectId, scopeId, envelope.senderRsaFingerprint); check();
  if (binding) {
    if (binding.signingPublicKey !== envelope.senderSigningPublicKey) throw new V3AuthenticationError("identity", "Подмена ключа подписи сообщения");
    return;
  }
  if (scopeId === "account") {
    let certificate: SigningCertificate | null = null;
    try { const result = await apiRequest<{ certificate?: SigningCertificate }>("/api/e2ee/signing-certificate?" + new URLSearchParams({ subjectId, rsa: envelope.senderRsaFingerprint, signing: envelope.senderSigningFingerprint }), { cache: "no-store", timeoutMs: PROOF_REQUEST_TIMEOUT_MS }); check(); certificate = result.certificate ?? null; } catch { check(); }
    if (certificate) {
      await verifySigningCertificate(certificate, subjectId, envelope.senderRsaPublicKey, envelope.senderSigningPublicKey); check();
      await establishV3Binding({ ownerId, subjectId, scopeId, rsaFingerprint: envelope.senderRsaFingerprint, signingFingerprint: envelope.senderSigningFingerprint, signingPublicKey: envelope.senderSigningPublicKey, source: "rsa-possession" });
      notifyTrustUpdated(ownerId); return;
    }
  }
  const taskKey = JSON.stringify([getE2EScopeGeneration(), ownerId, subjectId, scopeId, envelope.senderRsaFingerprint, envelope.senderSigningFingerprint]);
  let pending = enrollmentTasks.get(taskKey);
  if (!pending || pending.expiresAt <= Date.now()) {
    const task = (async () => {
      const existing = await readV3Enrollment(ownerId, subjectId, scopeId, envelope.senderRsaFingerprint, envelope.senderSigningFingerprint);
      const row = existing ?? await saveV3Enrollment({ ownerId, ...await createSigningEnrollment({ requesterId: ownerId, subjectId, scopeId, subjectRsaPublicKey: envelope.senderRsaPublicKey, subjectSigningPublicKey: envelope.senderSigningPublicKey }), rsaPublicKey: envelope.senderRsaPublicKey, signingPublicKey: envelope.senderSigningPublicKey, lastSentAt: Date.now() });
      check();
      if (Date.now() - (sentChallenges.get(row.cipher.id) ?? 0) > 20_000) {
        sentChallenges.set(row.cipher.id, Date.now());
        try { await apiRequest("/api/e2ee/signing-proof", { method: "POST", body: JSON.stringify({ operation: "challenge", cipher: row.cipher }), timeoutMs: PROOF_REQUEST_TIMEOUT_MS }); }
        catch { sentChallenges.delete(row.cipher.id); throw new V3AuthenticationError("pending", "Не удалось связаться для проверки подписи. Повторим после подключения"); }
      }
    })();
    pending = { expiresAt: Date.now() + 20_000, task }; enrollmentTasks.set(taskKey, pending);
    task.catch(() => enrollmentTasks.delete(taskKey));
    for (const [key, value] of enrollmentTasks) if (value.expiresAt <= Date.now()) enrollmentTasks.delete(key);
  }
  await pending.task; check();
  if (typeof window !== "undefined") window.dispatchEvent(new Event("eclipse:v3-proof-request"));
  throw new V3AuthenticationError("pending", "Подтверждаем подпись отправителя. Сообщение появится после проверки ключа");
}
export async function decryptV3Message(input: { cipherText: string; iv: string; encryptedKey?: string; privateKey?: CryptoKey; sharedKey?: string; expected: V3ExpectedContext }) {
  const ownerId = getActiveE2EUserId() ?? "", check = captureV3Account(ownerId), envelope = unpackV3Envelope(input.cipherText);
  const verify = (value: V3Envelope) => authenticateSigner(ownerId, value, input.expected);
  const text = input.sharedKey ? await decryptV3Shared({ ...input, sharedKey: input.sharedKey, authenticateSigner: verify })
    : await decryptV3Direct({ ...input, privateKey: input.privateKey!, encryptedKey: input.encryptedKey!, ownerId, authenticateSigner: verify });
  check(); await registerVerifiedV3Message(ownerId, envelope, input.expected); return text;
}
export async function encryptV3Message(input: { plainText: string; metadata: V3MessageMetadata; rsaPublicKey: string; recipientPublicKey?: string; sharedKey?: string }) {
  const ownerId = input.metadata.editorId ?? input.metadata.senderId;
  if (input.metadata.revision > 0) {
    const previous = await readV3Message(ownerId, input.metadata.scopeId, input.metadata.messageId);
    input = { ...input, metadata: { ...input.metadata, sentAt: previous?.header.sentAt ?? input.metadata.sentAt, previousSignatureHash: previous?.signatureHash ?? null } };
  }
  const own = await localV3Identity(ownerId, input.metadata.kind === "secret" ? input.metadata.scopeId : "account", (await canonicalRsaPublicKey(input.rsaPublicKey)).fingerprint);
  const contentHash = await fingerprintBytes(new TextEncoder().encode(JSON.stringify([input.plainText, input.metadata.kind, input.metadata.scopeId, input.metadata.senderId, input.metadata.editorId ?? null, input.metadata.recipientId, input.metadata.messageId, input.metadata.revision, input.metadata.previousSignatureHash ?? null, input.metadata.replyToMessageId, input.metadata.keyVersion, input.recipientPublicKey ?? null])));
  const result = await sealV3Outbox(ownerId, contentHash, async () => {
    const wire = input.sharedKey ? { ...await encryptV3Shared({ ...input, sharedKey: input.sharedKey, signing: own.signing }), encryptedKeyForSender: "", encryptedKeyForRecipient: "" }
      : await encryptV3Direct({ ...input, recipientPublicKey: input.recipientPublicKey!, signing: own.signing });
    return { ...wire, envelope: unpackV3Envelope(wire.cipherText) };
  });
  return result.wire;
}
/** Call only after the write has been accepted. A failed edit must not advance the replay ledger. */
export async function acknowledgeV3Outgoing(cipherText: string) {
  if (!isV3CipherText(cipherText)) return;
  const ownerId = getActiveE2EUserId() ?? "", envelope = unpackV3Envelope(cipherText);
  if ((envelope.editorId ?? envelope.senderId) !== ownerId) throw new V3AuthenticationError("identity", "Аккаунт изменился после отправки");
  await registerVerifiedV3Message(ownerId, envelope, { ...envelope, purpose: "history" });
}
export { isV3CipherText };
