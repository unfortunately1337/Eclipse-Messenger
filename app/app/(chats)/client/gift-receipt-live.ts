import type { DecryptedMessage } from "../types";
import { compareMessagesByTime } from "../chat-message-state";

type Scope = { ownerId: string; peerId: string; conversationId: string | null };
type Live = Scope & { message: DecryptedMessage; arrival: number };
const receipts = new Map<string, Live>();
const limit = 128;
let arrival = 0;

/** Capture which committed gifts arrived while a particular history read was in flight. */
export function giftHistoryWatermark() { return arrival; }

export function rememberCommittedGift(scope: Scope, message: DecryptedMessage) {
  const gift = message.systemPayload?.metadata?.gift;
  if (message.systemPayload?.eventType !== "gift" || !gift || !scope.conversationId || message.id !== "gift:" + gift.id ||
      !((message.senderId === scope.ownerId && gift.recipientId === scope.peerId) ||
        (message.senderId === scope.peerId && gift.recipientId === scope.ownerId))) return;
  const key = JSON.stringify([scope.ownerId, scope.conversationId, message.id]);
  if (receipts.has(key)) return;
  receipts.set(key, { ...scope, message, arrival: ++arrival });
  if (receipts.size > limit) receipts.delete(receipts.keys().next().value!);
}

/**
 * A history result can be older than a confirmed private-channel/local receipt.
 * Preserve only receipts observed during this read, within the same account and
 * conversation. API rows take precedence so reactions and server data survive.
 */
export function mergeGiftHistory(history: DecryptedMessage[], scope: Scope, since: number) {
  if (arrival === since) return history;
  const known = new Set(history.map(message => message.id));
  const live: DecryptedMessage[] = [];
  for (const receipt of receipts.values()) {
    if (receipt.arrival <= since || receipt.ownerId !== scope.ownerId || receipt.peerId !== scope.peerId ||
        (scope.conversationId && receipt.conversationId !== scope.conversationId) || known.has(receipt.message.id)) continue;
    known.add(receipt.message.id);
    live.push(receipt.message);
  }
  return live.length ? [...history, ...live].sort(compareMessagesByTime) : history;
}
