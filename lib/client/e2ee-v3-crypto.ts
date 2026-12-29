"use client";

import { assertV3Context, decodeBase64, encodeBase64, packV3Envelope, unpackV3Envelope, v3AdditionalData, v3HeaderSchema, v3SignatureData,
  V3AuthenticationError, V3_SUITE, type V3Envelope, type V3ExpectedContext, type V3Header } from "@/lib/e2ee-v3-envelope";

export type V3SigningIdentity = { privateKey: CryptoKey; publicKey: string; fingerprint: string };
export async function fingerprintBytes(bytes: Uint8Array<ArrayBuffer>) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), byte => byte.toString(16).padStart(2, "0")).join("");
}
export async function canonicalRsaPublicKey(value: string) {
  const key = await crypto.subtle.importKey("spki", decodeBase64(value), { name: "RSA-OAEP", hash: "SHA-256" }, true, ["encrypt"]);
  const bits = (key.algorithm as RsaHashedKeyAlgorithm).modulusLength;
  if (bits < 2048 || bits > 8192) throw new V3AuthenticationError("identity", "Недопустимый RSA-ключ v3");
  const bytes = new Uint8Array(await crypto.subtle.exportKey("spki", key));
  return { key, publicKey: encodeBase64(bytes), fingerprint: await fingerprintBytes(bytes) };
}
/** Independent Ed25519 key material, reproducible after restoring the existing RSA identity.
 * HKDF uses secret RSA material, never its public fingerprint. Message signatures use Ed25519; RSA-PSS authenticates only the domain-separated account signing certificate. */
export async function deriveAccountSigningIdentity(privateKeyBase64: string, publicKeyBase64: string): Promise<V3SigningIdentity> {
  const privateKey = await crypto.subtle.importKey("pkcs8", decodeBase64(privateKeyBase64), { name: "RSA-OAEP", hash: "SHA-256" }, true, ["decrypt"]);
  const jwk = await crypto.subtle.exportKey("jwk", privateKey);
  const publicKey = await canonicalRsaPublicKey(publicKeyBase64);
  const privatePublic = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, ext: true, key_ops: ["encrypt"] }, { name: "RSA-OAEP", hash: "SHA-256" }, true, ["encrypt"]);
  if (encodeBase64(await crypto.subtle.exportKey("spki", privatePublic)) !== publicKey.publicKey || !jwk.d) throw new V3AuthenticationError("identity", "Ключи RSA не соответствуют друг другу");
  const d = Uint8Array.from(atob(jwk.d.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
  const master = await crypto.subtle.importKey("raw", d, "HKDF", false, ["deriveBits"]);
  const seed = new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: decodeBase64(publicKey.publicKey), info: new TextEncoder().encode("eclipse:account-signing-identity:v3:Ed25519") }, master, 256));
  d.fill(0);
  const prefix = new Uint8Array([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20]);
  const pkcs8 = new Uint8Array(prefix.length + seed.length); pkcs8.set(prefix); pkcs8.set(seed, prefix.length); seed.fill(0);
  const temporary = await crypto.subtle.importKey("pkcs8", pkcs8, "Ed25519", true, ["sign"]);
  const signingJwk = await crypto.subtle.exportKey("jwk", temporary);
  if (!signingJwk.x) throw new V3AuthenticationError("identity", "Не удалось создать ключ подписи");
  const rawPublic = Uint8Array.from(atob(signingJwk.x.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
  const result = { privateKey: await crypto.subtle.importKey("pkcs8", pkcs8, "Ed25519", false, ["sign"]), publicKey: encodeBase64(rawPublic), fingerprint: await fingerprintBytes(rawPublic) };
  pkcs8.fill(0); return result;
}
export async function createDeviceSigningIdentity(): Promise<V3SigningIdentity> {
  const pair = await crypto.subtle.generateKey("Ed25519", false, ["sign", "verify"]) as CryptoKeyPair;
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { privateKey: pair.privateKey, publicKey: encodeBase64(publicKey), fingerprint: await fingerprintBytes(publicKey) };
}
export async function signingPublicKey(value: string) {
  const bytes = decodeBase64(value);
  if (bytes.length !== 32) throw new V3AuthenticationError("identity", "Некорректный ключ подписи Ed25519");
  return crypto.subtle.importKey("raw", bytes, "Ed25519", false, ["verify"]);
}
export async function verifyV3CryptographicSignature(envelope: V3Envelope) {
  const [rsa, signingFingerprint] = await Promise.all([canonicalRsaPublicKey(envelope.senderRsaPublicKey), fingerprintBytes(decodeBase64(envelope.senderSigningPublicKey))]);
  if (rsa.fingerprint !== envelope.senderRsaFingerprint || signingFingerprint !== envelope.senderSigningFingerprint ||
      !await crypto.subtle.verify("Ed25519", await signingPublicKey(envelope.senderSigningPublicKey), decodeBase64(envelope.signature), v3SignatureData(envelope))) {
    throw new V3AuthenticationError("signature", "Подпись сообщения недействительна. Содержимое не показано");
  }
}
export type V3MessageMetadata = Omit<V3Header, "version" | "suite" | "senderRsaPublicKey" | "senderRsaFingerprint" | "recipientRsaFingerprint" | "senderSigningPublicKey" | "senderSigningFingerprint">;
async function header(input: { metadata: V3MessageMetadata; rsaPublicKey: string; signing: V3SigningIdentity; recipientPublicKey?: string }) {
  const rsa = await canonicalRsaPublicKey(input.rsaPublicKey);
  return v3HeaderSchema.parse({ ...input.metadata, version: 3, suite: V3_SUITE, senderRsaPublicKey: rsa.publicKey, senderRsaFingerprint: rsa.fingerprint,
    recipientRsaFingerprint: input.recipientPublicKey ? (await canonicalRsaPublicKey(input.recipientPublicKey)).fingerprint : null,
    senderSigningPublicKey: input.signing.publicKey, senderSigningFingerprint: input.signing.fingerprint });
}
async function seal(input: { plainText: string; header: V3Header; key: CryptoKey; signing: V3SigningIdentity; rawKey?: Uint8Array<ArrayBuffer>; recipientPublicKey?: string }) {
  const aad = v3AdditionalData(input.header), iv = crypto.getRandomValues(new Uint8Array(12));
  const cipherText = encodeBase64(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, input.key, new TextEncoder().encode(input.plainText)));
  let encryptedKeyForSender = "", encryptedKeyForRecipient = "";
  if (input.rawKey && input.recipientPublicKey) {
    const label = new Uint8Array(await crypto.subtle.digest("SHA-256", aad));
    encryptedKeyForSender = encodeBase64(await crypto.subtle.encrypt({ name: "RSA-OAEP", label }, (await canonicalRsaPublicKey(input.header.senderRsaPublicKey)).key, input.rawKey));
    encryptedKeyForRecipient = encodeBase64(await crypto.subtle.encrypt({ name: "RSA-OAEP", label }, (await canonicalRsaPublicKey(input.recipientPublicKey)).key, input.rawKey));
  }
  const unsigned = { ...input.header, iv: encodeBase64(iv), cipherText, encryptedKeyForSender, encryptedKeyForRecipient };
  const envelope = { ...unsigned, signature: encodeBase64(await crypto.subtle.sign("Ed25519", input.signing.privateKey, v3SignatureData(unsigned))) };
  return { cipherText: packV3Envelope(envelope), iv: envelope.iv, encryptedKeyForSender, encryptedKeyForRecipient };
}
export async function encryptV3Direct(input: { plainText: string; metadata: V3MessageMetadata; rsaPublicKey: string; signing: V3SigningIdentity; recipientPublicKey: string }) {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  return seal({ ...input, key, header: await header(input), rawKey: new Uint8Array(await crypto.subtle.exportKey("raw", key)) });
}
export async function encryptV3Shared(input: { plainText: string; metadata: V3MessageMetadata; rsaPublicKey: string; signing: V3SigningIdentity; sharedKey: string }) {
  const key = await crypto.subtle.importKey("raw", decodeBase64(input.sharedKey), "AES-GCM", false, ["encrypt"]);
  const result = await seal({ ...input, key, header: await header(input) });
  return { cipherText: result.cipherText, iv: result.iv };
}
type VerifyInput = { cipherText: string; iv: string; expected: V3ExpectedContext; authenticateSigner: (envelope: V3Envelope) => Promise<void> };
async function verifiedEnvelope(input: VerifyInput) {
  const envelope = unpackV3Envelope(input.cipherText);
  assertV3Context(envelope, input.expected);
  if (envelope.iv !== input.iv) throw new V3AuthenticationError("invalid", "IV сообщения отличается от подписанного конверта");
  await verifyV3CryptographicSignature(envelope);
  await input.authenticateSigner(envelope);
  return envelope;
}
export async function decryptV3Direct(input: VerifyInput & { privateKey: CryptoKey; encryptedKey: string; ownerId: string }) {
  const envelope = await verifiedEnvelope(input);
  const ownCopy = envelope.senderId === input.ownerId;
  if (!ownCopy && envelope.recipientId !== input.ownerId) throw new V3AuthenticationError("context", "Сообщение предназначено другому аккаунту");
  const wrapped = ownCopy ? envelope.encryptedKeyForSender : envelope.encryptedKeyForRecipient;
  if (wrapped !== input.encryptedKey) throw new V3AuthenticationError("invalid", "RSA-конверт отличается от подписанного сообщения");
  const label = new Uint8Array(await crypto.subtle.digest("SHA-256", v3AdditionalData(envelope)));
  const raw = await crypto.subtle.decrypt({ name: "RSA-OAEP", label }, input.privateKey, decodeBase64(wrapped));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decodeBase64(envelope.iv), additionalData: v3AdditionalData(envelope) }, key, decodeBase64(envelope.cipherText));
  return new TextDecoder().decode(plain);
}
export async function decryptV3Shared(input: VerifyInput & { sharedKey: string }) {
  const envelope = await verifiedEnvelope(input);
  const key = await crypto.subtle.importKey("raw", decodeBase64(input.sharedKey), "AES-GCM", false, ["decrypt"]);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: decodeBase64(envelope.iv), additionalData: v3AdditionalData(envelope) }, key, decodeBase64(envelope.cipherText)));
}
