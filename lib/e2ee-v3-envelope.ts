import { z } from "zod";

export const V3_SUITE = "RSA-OAEP-SHA256+A256GCM+Ed25519" as const;
export const V3_WIRE_LIMIT = 1_900_000;
const magic = new Uint8Array([69, 67, 76, 80, 83, 69, 51, 0]);
const text = z.string().min(1).max(256);
const base64 = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/);
const fingerprint = z.string().regex(/^[0-9a-f]{64}$/);
const timestamp = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/).refine(value => {
  try { return new Date(value).toISOString() === value; } catch { return false; }
});
export const v3HeaderSchema = z.object({
  version: z.literal(3), suite: z.literal(V3_SUITE),
  kind: z.enum(["direct", "saved", "secret", "group", "channel"]),
  scopeId: text, senderId: text, recipientId: text.nullable(), messageId: text,
  revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  editorId: text.nullable().optional(), previousSignatureHash: fingerprint.nullable().optional(),
  sentAt: timestamp, editedAt: timestamp.nullable(),
  replyToMessageId: text.nullable(), keyVersion: z.number().int().positive().nullable(),
  senderRsaPublicKey: base64.min(20).max(20000), senderRsaFingerprint: fingerprint,
  recipientRsaFingerprint: fingerprint.nullable(),
  senderSigningPublicKey: base64.length(44), senderSigningFingerprint: fingerprint,
}).strict();
export const v3EnvelopeSchema = v3HeaderSchema.extend({
  iv: base64.length(16), cipherText: base64.min(24).max(1_250_000),
  encryptedKeyForSender: z.string().max(1368), encryptedKeyForRecipient: z.string().max(1368),
  signature: base64.length(88),
}).strict().superRefine((value, ctx) => {
  const shared = value.kind === "group" || value.kind === "channel";
  if (shared ? value.recipientId !== null || value.recipientRsaFingerprint !== null || value.keyVersion === null || value.encryptedKeyForSender !== "" || value.encryptedKeyForRecipient !== ""
    : value.recipientId === null || value.recipientRsaFingerprint === null || value.keyVersion !== null || !/^[A-Za-z0-9+/]+={0,2}$/.test(value.encryptedKeyForSender) || !/^[A-Za-z0-9+/]+={0,2}$/.test(value.encryptedKeyForRecipient)) {
    ctx.addIssue({ code: "custom", message: "Inconsistent v3 encryption mode" });
  }
});
export type V3Header = z.infer<typeof v3HeaderSchema>;
export type V3Envelope = z.infer<typeof v3EnvelopeSchema>;
export type V3ExpectedContext = {
  kind: V3Header["kind"]; scopeId: string; senderId: string;
  messageId?: string; replyToMessageId?: string | null; keyVersion?: number | null;
  purpose: "history" | "realtime" | "preview";
};
export class V3AuthenticationError extends Error {
  constructor(public readonly code: "invalid" | "context" | "signature" | "identity" | "pending" | "downgrade" | "replay", message: string) {
    super(message); this.name = "V3AuthenticationError";
  }
}
/** Missing local historical key material can use normal encrypted-backup recovery.
 * Signature/context failures must never be converted into this recoverable error. */
export class V3KeyUnavailableError extends Error {
  constructor(message: string) { super(message); this.name = "V3KeyUnavailableError"; }
}
export function encodeBase64(bytes: Uint8Array | ArrayBuffer) {
  const value = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (let offset = 0; offset < value.length; offset += 16384) binary += String.fromCharCode(...value.subarray(offset, offset + 16384));
  return btoa(binary);
}
export function decodeBase64(value: string) {
  if (!value || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new V3AuthenticationError("invalid", "Некорректный конверт v3");
  const bytes = Uint8Array.from(atob(value), char => char.charCodeAt(0));
  if (encodeBase64(bytes) !== value) throw new V3AuthenticationError("invalid", "Неканонический конверт v3");
  return bytes;
}
function headerArray(header: V3Header) {
  return [header.version, header.suite, header.kind, header.scopeId, header.senderId, header.recipientId, header.messageId,
    header.revision, header.sentAt, header.editedAt, header.replyToMessageId, header.keyVersion, header.senderRsaPublicKey, header.senderRsaFingerprint,
    header.recipientRsaFingerprint, header.senderSigningPublicKey, header.senderSigningFingerprint, header.editorId ?? null, header.previousSignatureHash ?? null];
}
export function v3AdditionalData(header: V3Header) {
  return new TextEncoder().encode(JSON.stringify(["eclipse:message-aad:v3", ...headerArray(header)]));
}
export function v3SignatureData(envelope: Omit<V3Envelope, "signature">) {
  return new TextEncoder().encode(JSON.stringify(["eclipse:message-signature:v3", ...headerArray(envelope), envelope.iv,
    envelope.cipherText, envelope.encryptedKeyForSender, envelope.encryptedKeyForRecipient]));
}
export function directV3Scope(firstId: string, secondId: string) { return `direct:${JSON.stringify([firstId, secondId].sort())}`; }
export function isV3CipherText(value: string) {
  try {
    const prefix = Uint8Array.from(atob(value.slice(0, 12)), char => char.charCodeAt(0));
    return magic.every((byte, index) => prefix[index] === byte);
  } catch { return false; }
}
export function packV3Envelope(envelope: V3Envelope) {
  const bytes = new TextEncoder().encode(JSON.stringify(v3EnvelopeSchema.parse(envelope)));
  const packed = new Uint8Array(magic.length + bytes.length); packed.set(magic); packed.set(bytes, magic.length);
  const result = encodeBase64(packed);
  if (result.length > V3_WIRE_LIMIT) throw new V3AuthenticationError("invalid", "Сообщение слишком большое для конверта v3");
  return result;
}
export function unpackV3Envelope(value: string): V3Envelope {
  try {
    if (value.length > V3_WIRE_LIMIT || !isV3CipherText(value)) throw new Error("Invalid v3 marker");
    return v3EnvelopeSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(decodeBase64(value).subarray(magic.length))));
  } catch { throw new V3AuthenticationError("invalid", "Повреждён или изменён конверт сообщения v3"); }
}
export function assertV3Context(envelope: V3Envelope, expected: V3ExpectedContext) {
  if (envelope.kind !== expected.kind || envelope.scopeId !== expected.scopeId || envelope.senderId !== expected.senderId ||
      (expected.messageId !== undefined && envelope.messageId !== expected.messageId) ||
      (expected.replyToMessageId !== undefined && envelope.replyToMessageId !== expected.replyToMessageId) ||
      (expected.keyVersion !== undefined && envelope.keyVersion !== expected.keyVersion)) {
    throw new V3AuthenticationError("context", "Подпись сообщения относится к другому чату, отправителю или сообщению");
  }
}
