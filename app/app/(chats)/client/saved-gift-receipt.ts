import type { DecryptedMessage, RealtimeMessagePayload } from "../types";
import type { GiftItem } from "@/lib/gifts";

export function savedGiftReceipt(ownerId: string, value: RealtimeMessagePayload) {
  const systemPayload = value.systemPayload;
  const gift = systemPayload?.metadata?.gift;
  if (value.chatType !== "saved" || value.fromLink !== "saved" || !value.conversationId || value.senderId !== ownerId ||
      systemPayload?.eventType !== "gift" || gift?.selfGift !== true || gift.recipientId !== ownerId || value.id !== "gift:" + gift.id) {
    return null;
  }
  const candidate = (value as RealtimeMessagePayload & { collectionGift?: GiftItem }).collectionGift;
  const item = candidate?.id === gift.id && candidate.kind === gift.kind && typeof candidate.displayed === "boolean" ? candidate : null;
  const message: DecryptedMessage = {
    id: value.id, senderId: value.senderId, text: systemPayload.title, systemPayload,
    createdAt: value.createdAt, reactions: value.reactions ?? [],
  };
  return { message, item, conversationId: value.conversationId };
}
