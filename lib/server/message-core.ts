import { createHmac, randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError } from "./http";

export type MessageCoreInput = {
  kind: "direct" | "saved" | "group" | "channel";
  scopeId: string;
  senderId: string;
  peerId?: string;
  messageId: string;
  cipherText: string;
  iv: string;
  encryptedKeyForSender?: string;
  encryptedKeyForRecipient?: string;
  replyToMessageId: string | null;
  senderKeyId?: string | null;
  senderKeyVersion?: number | null;
  recipientKeyId?: string | null;
  recipientKeyVersion?: number | null;
  keyVersion?: number | null;
};

export type CoreMessage = {
  id: string; senderId: string; authorId: string; text: string | null;
  cipherText: string; iv: string; encryptedKeyForSender: string;
  replyToMessageId: string | null; keyVersion: number | null;
  viewsCount: number; createdAt: Date;
};
const resultSchema = z.object({
  ok: z.literal(true),
  message: z.object({
    id: z.string(), senderId: z.string().optional(), authorId: z.string().optional(),
    text: z.string().nullable().optional(), cipherText: z.string(), iv: z.string(),
    encryptedKeyForSender: z.string().optional(), replyToMessageId: z.string().nullable(),
    keyVersion: z.number().int().nullable().optional(), viewsCount: z.number().int().optional(),
    createdAt: z.iso.datetime().transform(value => new Date(value)).refine(date => Number.isFinite(date.getTime())),
  }),
});

/** Called only AFTER the existing API's auth, privacy, rate and v3 signature gates.
 * Returning null means the service was not configured, never that a write failed.
 * Once issued, an ambiguous write MUST be retried using the same message ID.
 */
export async function createMessageInCore(input: MessageCoreInput, sessionId: string): Promise<CoreMessage | null> {
  const endpoint = process.env.MESSAGE_CORE_URL?.trim();
  if (!endpoint) return null;
  let url: URL;
  try {
    url = new URL(endpoint);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== "/") throw new Error();
    url.pathname = "/internal/messages/create";
  } catch { throw new HttpError(503, "Некорректная настройка сервиса сообщений"); }
  const authKey = process.env.MESSAGE_CORE_AUTH_KEY?.trim() ?? "";
  if (!/^[a-f\d]{64}$/i.test(authKey)) throw new HttpError(503, "Не настроен доступ к сервису сообщений");
  const body = JSON.stringify({ userId: input.senderId, sessionId, issuedAt: Date.now(), nonce: randomUUID(), message: input });
  const signature = createHmac("sha256", Buffer.from(authKey, "hex")).update("eclipse:message-core:v1:").update(body).digest("hex");
  try {
    // Domain-separated signed commands avoid storing/fetching large ciphertexts
    // through Redis. Rust atomically checks the session and consumes the nonce.
    const response = await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Eclipse-Core-Signature": signature },
      body, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      if (body?.error === "ECLIPSE_KEY_ROTATION_REQUIRED") throw new Error("ECLIPSE_KEY_ROTATION_REQUIRED");
      if (body?.error === "ECLIPSE_MEMBERSHIP_REQUIRED" || response.status === 403) throw new HttpError(403, "Нет доступа к отправке в этот чат");
      if (response.status === 401) throw new HttpError(401, "Сессия завершена");
      if (response.status === 409) throw new HttpError(409, "Идентификатор сообщения уже использован или чат изменился. Обновите чат");
      throw new HttpError(503, "Сервис сообщений временно недоступен. Повторите отправку");
    }
    const result = resultSchema.parse(await response.json());
    const message = result.message;
    if (message.id !== input.messageId || message.cipherText !== input.cipherText || message.iv !== input.iv
      || message.replyToMessageId !== input.replyToMessageId
      || (input.kind === "channel" ? message.authorId : message.senderId) !== input.senderId
      || (input.kind === "direct" || input.kind === "saved"
        ? message.encryptedKeyForSender !== input.encryptedKeyForSender : message.keyVersion !== input.keyVersion)) {
      throw new HttpError(503, "Некорректный ответ сервиса сообщений");
    }
    return { ...message, senderId: message.senderId ?? message.authorId!, authorId: message.authorId ?? message.senderId!,
      text: message.text ?? null, encryptedKeyForSender: message.encryptedKeyForSender ?? "",
      keyVersion: message.keyVersion ?? null, viewsCount: message.viewsCount ?? 0 };
  } catch (error) {
    if (error instanceof HttpError || error instanceof Error && error.message === "ECLIPSE_KEY_ROTATION_REQUIRED") throw error;
    // No legacy fallback here: the transaction might already have committed.
    throw new HttpError(503, "Не удалось подтвердить отправку. Повторите её с тем же сообщением");
  }
}
