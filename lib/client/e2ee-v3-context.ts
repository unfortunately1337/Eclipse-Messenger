"use client";
import { directV3Scope, type V3ExpectedContext } from "@/lib/e2ee-v3-envelope";
import type { ConversationResponse } from "@/app/app/(chats)/types";
import type { V3MessageMetadata } from "./e2ee-v3-crypto";

export function directV3Context(ownerId: string, peerId: string, link: string, senderId: string, messageId?: string, replyToMessageId?: string | null, purpose: V3ExpectedContext["purpose"] = "history"): V3ExpectedContext {
  const secret = link.startsWith("secret-"), saved = link === "saved";
  return { kind: secret ? "secret" : saved ? "saved" : "direct", scopeId: secret ? `secret:${link.slice(7)}` : saved ? `saved:${ownerId}` : directV3Scope(ownerId, peerId), senderId, messageId, replyToMessageId, keyVersion: null, purpose };
}
export function sharedV3Context(kind: "group" | "channel", chatId: string, senderId: string, keyVersion: number, messageId?: string, replyToMessageId?: string | null, purpose: V3ExpectedContext["purpose"] = "history"): V3ExpectedContext {
  return { kind, scopeId: `${kind}:${chatId}`, senderId, keyVersion, messageId, replyToMessageId, purpose };
}
export function outgoingV3Metadata(ownerId: string, conversation: ConversationResponse, link: string, messageId: string, replyToMessageId: string | null, keyVersion: number | null, sentAt = new Date().toISOString(), revision = 0, editedAt: string | null = null): V3MessageMetadata {
  const shared = conversation.chatType === "group" || conversation.chatType === "channel";
  const context = shared ? sharedV3Context(conversation.chatType as "group" | "channel", (conversation.chatType === "group" ? conversation.group?.id : conversation.channel?.id) ?? "", ownerId, keyVersion!, messageId, replyToMessageId)
    : directV3Context(ownerId, conversation.peer?.id ?? ownerId, link, ownerId, messageId, replyToMessageId);
  return { kind: context.kind, scopeId: context.scopeId, senderId: ownerId, recipientId: shared ? null : context.kind === "saved" ? ownerId : conversation.peer?.id ?? null, messageId, revision, sentAt: new Date(sentAt).toISOString(), editedAt, replyToMessageId, keyVersion };
}
