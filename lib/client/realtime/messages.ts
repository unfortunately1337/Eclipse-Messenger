"use client";
import type { MessageNotificationEvent } from "./notifications";
import { acquireRealtime } from "./connection";
type RawMessageEvent = {
  id?: unknown;
  messageId?: unknown;
  chatId?: unknown;
  conversationId?: unknown;
  fromLink?: unknown;
  groupLink?: unknown;
  channelLink?: unknown;
  peerLink?: unknown;
  senderId?: unknown;
  senderName?: unknown;
  fromDisplayName?: unknown;
  senderAvatar?: unknown;
  senderAvatarUrl?: unknown;
  avatar?: unknown;
  text?: unknown;
  createdAt?: unknown;
  cipherText?: unknown;
  iv?: unknown;
  encryptedKey?: unknown;
  keyVersion?: unknown;
};


function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function readString(value: unknown): string | null {
  return isNonEmptyString(value) ? value.trim() : null;
}

function normalizeIncomingMessage(raw: unknown): MessageNotificationEvent | null {
  const payload = (raw ?? {}) as RawMessageEvent;
  const messageId = readString(payload.messageId) ?? readString(payload.id);
  const chatId =
    readString(payload.chatId) ??
    readString(payload.groupLink) ??
    readString(payload.channelLink) ??
    readString(payload.peerLink) ??
    readString(payload.fromLink) ??
    readString(payload.conversationId);

  if (!messageId || !chatId) {
    return null;
  }

  return {
    messageId,
    chatId,
    senderId: readString(payload.senderId) ?? "",
    senderName: readString(payload.senderName) ?? readString(payload.fromDisplayName) ?? "New message",
    senderAvatar:
      readString(payload.senderAvatar) ??
      readString(payload.senderAvatarUrl) ??
      readString(payload.avatar) ??
      "",
    text: readString(payload.text) ?? "",
    createdAt: readString(payload.createdAt) ?? new Date().toISOString(),
    cipherText: readString(payload.cipherText),
    iv: readString(payload.iv),
    encryptedKey: readString(payload.encryptedKey),
    keyVersion: payload.keyVersion != null ? Number(payload.keyVersion) : null,
  };
}


export async function subscribeToUserMessageEvents(options: { userId: string; onMessage: (message: MessageNotificationEvent) => void | Promise<void> }): Promise<() => void> {
 const connection = acquireRealtime(options.userId);
 connection.bind("message:new", async raw => { const message = normalizeIncomingMessage(raw); if (message) await options.onMessage(message); });
 return () => connection.disconnect();
}
