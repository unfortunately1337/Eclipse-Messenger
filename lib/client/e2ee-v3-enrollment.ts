"use client";

import { z } from "zod";
import { decodeBase64, encodeBase64, V3AuthenticationError } from "@/lib/e2ee-v3-envelope";
import { canonicalRsaPublicKey, fingerprintBytes, signingPublicKey, type V3SigningIdentity } from "./e2ee-v3-crypto";

const text = z.string().min(1).max(256);
const fingerprint = z.string().regex(/^[0-9a-f]{64}$/);
export const signingEnrollmentTranscriptSchema = z.object({
  version: z.literal(3), id: z.string().uuid(), requesterId: text, subjectId: text, scopeId: text,
  rsaFingerprint: fingerprint, signingFingerprint: fingerprint,
  nonce: z.string().length(44), expiresAt: z.number().int().positive(),
}).strict();
export type SigningEnrollmentTranscript = z.infer<typeof signingEnrollmentTranscriptSchema>;
export type SigningEnrollmentCipher = { id: string; requesterId: string; subjectId: string; scopeId: string; rsaFingerprint: string; signingFingerprint: string; iv: string; cipherText: string; encryptedKey: string; expiresAt: number };
export function signingEnrollmentData(transcript: SigningEnrollmentTranscript) {
  return new TextEncoder().encode(JSON.stringify(["eclipse:RSA-possession-signing-binding:v3", transcript.version, transcript.id, transcript.requesterId,
    transcript.subjectId, transcript.scopeId, transcript.rsaFingerprint, transcript.signingFingerprint, transcript.nonce, transcript.expiresAt]));
}
function context(input: Pick<SigningEnrollmentCipher, "id" | "requesterId" | "subjectId" | "scopeId">) {
  return new TextEncoder().encode(JSON.stringify(["eclipse:signing-enrollment:v3", input.id, input.requesterId, input.subjectId, input.scopeId]));
}
/** Keep transcript/nonce only in the requester's local DB. The server gets cipher, never nonce. */
export async function createSigningEnrollment(input: { requesterId: string; subjectId: string; scopeId: string; subjectRsaPublicKey: string; subjectSigningPublicKey: string; now?: number }) {
  const rsa = await canonicalRsaPublicKey(input.subjectRsaPublicKey), signing = decodeBase64(input.subjectSigningPublicKey);
  await signingPublicKey(input.subjectSigningPublicKey);
  const transcript = signingEnrollmentTranscriptSchema.parse({ version: 3, id: crypto.randomUUID(), requesterId: input.requesterId, subjectId: input.subjectId,
    scopeId: input.scopeId, rsaFingerprint: rsa.fingerprint, signingFingerprint: await fingerprintBytes(signing),
    nonce: encodeBase64(crypto.getRandomValues(new Uint8Array(32))), expiresAt: (input.now ?? Date.now()) + 120_000 });
  const aad = context(transcript), label = new Uint8Array(await crypto.subtle.digest("SHA-256", aad));
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher: SigningEnrollmentCipher = { id: transcript.id, requesterId: transcript.requesterId, subjectId: transcript.subjectId, scopeId: transcript.scopeId,
    rsaFingerprint: transcript.rsaFingerprint, signingFingerprint: transcript.signingFingerprint,
    expiresAt: transcript.expiresAt, iv: encodeBase64(iv),
    cipherText: encodeBase64(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, new TextEncoder().encode(JSON.stringify(transcript)))),
    encryptedKey: encodeBase64(await crypto.subtle.encrypt({ name: "RSA-OAEP", label }, rsa.key, await crypto.subtle.exportKey("raw", key))) };
  return { transcript, cipher };
}
/** Not a general RSA decryption oracle: return only a signature for this exact local RSA/Ed pair. */
export async function answerSigningEnrollment(input: { cipher: SigningEnrollmentCipher; ownerId: string; scopeId: string; rsaPublicKey: string; rsaPrivateKey: CryptoKey; signing: V3SigningIdentity; now?: number }) {
  const { cipher } = input, now = input.now ?? Date.now();
  if (cipher.subjectId !== input.ownerId || cipher.scopeId !== input.scopeId || cipher.expiresAt < now || cipher.expiresAt > now + 125_000) throw new V3AuthenticationError("identity", "Запрос проверки ключа устарел или относится к другому аккаунту");
  const aad = context(cipher), label = new Uint8Array(await crypto.subtle.digest("SHA-256", aad));
  const raw = await crypto.subtle.decrypt({ name: "RSA-OAEP", label }, input.rsaPrivateKey, decodeBase64(cipher.encryptedKey));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decodeBase64(cipher.iv), additionalData: aad }, key, decodeBase64(cipher.cipherText));
  const transcript = signingEnrollmentTranscriptSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plain)));
  if (decodeBase64(transcript.nonce).length !== 32 || transcript.id !== cipher.id || transcript.requesterId !== cipher.requesterId || transcript.subjectId !== input.ownerId ||
      transcript.scopeId !== input.scopeId || transcript.expiresAt !== cipher.expiresAt || transcript.rsaFingerprint !== cipher.rsaFingerprint || transcript.signingFingerprint !== cipher.signingFingerprint ||
      transcript.rsaFingerprint !== (await canonicalRsaPublicKey(input.rsaPublicKey)).fingerprint || transcript.signingFingerprint !== input.signing.fingerprint) throw new V3AuthenticationError("identity", "Запрос пытается привязать другой ключ подписи");
  return encodeBase64(await crypto.subtle.sign("Ed25519", input.signing.privateKey, signingEnrollmentData(transcript)));
}
export async function verifySigningEnrollment(transcript: SigningEnrollmentTranscript, publicKey: string, signature: string, now = Date.now()) {
  const local = signingEnrollmentTranscriptSchema.parse(transcript);
  if (local.expiresAt < now || local.expiresAt > now + 125_000 || await fingerprintBytes(decodeBase64(publicKey)) !== local.signingFingerprint ||
      !await crypto.subtle.verify("Ed25519", await signingPublicKey(publicKey), decodeBase64(signature), signingEnrollmentData(local))) {
    throw new V3AuthenticationError("identity", "Не подтверждено владение доверенным RSA-ключом отправителя");
  }
}
