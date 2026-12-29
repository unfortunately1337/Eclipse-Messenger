import { randomUUID } from "node:crypto";
import { redis } from "./redis";
import { isNotificationChatVisible } from "./notification-view";

type MessagePayload = {
  messageId: string; chatId: string; senderId: string; senderName: string;
  senderAvatar?: string | null; text: string; createdAt: string; deepLink?: string;
  cipherText?: string | null; iv?: string | null; encryptedKey?: string | null; keyVersion?: number | null;
};

export async function publishMessagePush(userId: string, payload: MessagePayload) {
  if (await isNotificationChatVisible(userId, payload.chatId)) return;
  // Wake the worker without copying plaintext or potentially oversized cipher
  // envelopes. The authenticated payload endpoint supplies encrypted content.
  await redis.enqueuePush(JSON.stringify({ id: randomUUID(), userId, expiresAt: Date.now() + 600000,
    data: { messageId: payload.messageId, chatId: payload.chatId, senderId: payload.senderId,
      senderName: payload.senderName.slice(0,128), senderAvatar: (payload.senderAvatar ?? "").slice(0,512),
      createdAt: payload.createdAt, deepLink: payload.deepLink ?? `/chat/${encodeURIComponent(payload.chatId)}`,
      text: "New message", recipientId: userId } }));
}

export async function publishCallPush(userId: string, data: { callId: string; state: "ringing" | "missed" | "closed"; expiresAt: number }) {
  await redis.enqueuePush(JSON.stringify({ id: randomUUID(), userId,
    expiresAt: data.state === "ringing" ? data.expiresAt : Date.now() + 600000,
    data: { type: "call", recipientId: userId, ...data } }));
}
