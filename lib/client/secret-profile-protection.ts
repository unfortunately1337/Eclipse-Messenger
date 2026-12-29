import type { ConversationResponse } from "@/app/app/(chats)/types";

export type SecretProfileProtection = { chatId: string; version: number; ownKey?: string; peerKey?: string };
/** A profile opened from search or another chat must never inherit a secret chat's badge. */
export function secretProfileProtection(selectedLink: string | null, conversation: ConversationResponse | null, profileId: string): SecretProfileProtection | null {
  if (!selectedLink?.startsWith("secret-") || conversation?.chatType !== "direct" || conversation.peer?.id !== profileId) return null;
  const chatId = selectedLink.slice(7);
  if (!chatId || conversation.conversationId !== `secret:${chatId}`) return null;
  return { chatId, version: conversation.secretCrypto?.version ?? 0, ownKey: conversation.secretCrypto?.ownPublicKey ?? undefined, peerKey: conversation.peer.publicKey ?? undefined };
}
