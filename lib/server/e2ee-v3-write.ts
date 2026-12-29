import { createPublicKey, verify } from "node:crypto";
import { HttpError } from "./http";
import { assertV3Context, isV3CipherText, unpackV3Envelope, v3SignatureData, type V3ExpectedContext } from "@/lib/e2ee-v3-envelope";

type Wire = { cipherText?: string | null; iv?: string | null; encryptedKeyForSender?: string; encryptedKeyForRecipient?: string };
/** Structural/signature gate only. Clients independently authenticate the signer identity. */
export function validateV3Write(wire: Wire, expected: V3ExpectedContext & { actorId: string; recipientId?: string | null; edit?: boolean }, prior?: { cipherText: string | null; createdAt: Date; replyToMessageId: string | null }) {
  if (!wire.cipherText || !isV3CipherText(wire.cipherText)) {
    if (prior?.cipherText && isV3CipherText(prior.cipherText)) throw new HttpError(409, "Нельзя заменить подписанное сообщение старым форматом");
    return null; // Legacy clients remain supported during migration.
  }
  try {
    const envelope = unpackV3Envelope(wire.cipherText);
    if (!expected.messageId) throw new Error("A v3 write requires a stable client message ID");
    assertV3Context(envelope, expected);
    if (envelope.iv !== wire.iv || (envelope.editorId ?? envelope.senderId) !== expected.actorId ||
      (expected.recipientId !== undefined && envelope.recipientId !== expected.recipientId) ||
      (wire.encryptedKeyForSender !== undefined && envelope.encryptedKeyForSender !== wire.encryptedKeyForSender) ||
      (wire.encryptedKeyForRecipient !== undefined && envelope.encryptedKeyForRecipient !== wire.encryptedKeyForRecipient)) throw new Error("Envelope mismatch");
    const der = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(envelope.senderSigningPublicKey, "base64")]);
    if (!verify(null, v3SignatureData(envelope), createPublicKey({ key: der, format: "der", type: "spki" }), Buffer.from(envelope.signature, "base64"))) throw new Error("Invalid signature");
    if (expected.edit) {
      if (!prior || envelope.revision < 1 || !envelope.editedAt || envelope.replyToMessageId !== prior.replyToMessageId) throw new Error("Invalid edit");
      const previous = prior.cipherText && isV3CipherText(prior.cipherText) ? unpackV3Envelope(prior.cipherText) : null;
      const signatureHash = previous ? requireSignatureHash(previous.signature) : null;
      if (envelope.previousSignatureHash !== signatureHash || envelope.sentAt !== (previous?.sentAt ?? prior.createdAt.toISOString()) || envelope.revision <= (previous?.revision ?? 0)) throw new HttpError(409, "Сообщение уже изменено на другом устройстве. Обновите чат");
    } else if (envelope.revision !== 0 || envelope.editedAt !== null || envelope.editorId || envelope.previousSignatureHash) throw new Error("Invalid initial revision");
    return envelope;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "Некорректная подпись или контекст сообщения v3");
  }
}
import { createHash } from "node:crypto";
function requireSignatureHash(signature: string) { return createHash("sha256").update(signature).digest("hex"); }
