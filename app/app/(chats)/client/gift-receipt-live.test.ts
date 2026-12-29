import { describe, expect, it } from "vitest";
import { appendAndSortMessages } from "../chat-message-state";
import type { DecryptedMessage } from "../types";
import { giftHistoryWatermark, mergeGiftHistory, rememberCommittedGift } from "./gift-receipt-live";

const make = (id: string, senderId = "fixture-sender", recipientId = "fixture-receiver"): DecryptedMessage => ({
  id: "gift:" + id, senderId, text: "Gift", createdAt: "2030-01-01T00:00:02Z",
  systemPayload: { eventType: "gift", title: "Gift", body: "", metadata: { gift: { id, kind: "frog", price: 500, greeting: null, recipientId } } },
});
const owner = { ownerId: "fixture-receiver", peerId: "fixture-sender", conversationId: "fixture-chat" };

describe("confirmed gift receipts crossing an older history response", () => {
  it("keeps live gifts on cold and warm opens with exact account/conversation isolation", () => {
    const start = giftHistoryWatermark(), gift = make("race");
    rememberCommittedGift(owner, gift);
    const history = [{ id: "old", senderId: "fixture-sender", createdAt: "2030-01-01T00:00:01Z", text: "Earlier message" }];
    expect(mergeGiftHistory(history, owner, start).map(message => message.id)).toEqual(["old", gift.id]);
    expect(mergeGiftHistory([], { ...owner, conversationId: null }, start)).toEqual([gift]);
    expect(mergeGiftHistory(history, { ...owner, conversationId: "old-deleted-chat" }, start)).toBe(history);
    expect(mergeGiftHistory(history, { ...owner, ownerId: "fixture-other" }, start)).toBe(history);
    expect(mergeGiftHistory(history, { ...owner, peerId: "fixture-other" }, start)).toBe(history);
    expect(mergeGiftHistory(history, owner, giftHistoryWatermark())).toBe(history);
  });

  it("deduplicates replayed IDs, preserves the canonical row, and rejects mismatched participants", () => {
    const start = giftHistoryWatermark(), gift = make("replay");
    rememberCommittedGift(owner, gift);
    rememberCommittedGift(owner, gift);
    rememberCommittedGift(owner, make("wrong-recipient", "fixture-sender", "fixture-other"));
    expect(mergeGiftHistory([], owner, start)).toEqual([gift]);
    const server = [{ ...gift, text: "Canonical row" }];
    expect(mergeGiftHistory(server, owner, start)).toBe(server);
  });

  it("does not mistake an ordinary pending message with the same text for a gift", () => {
    const receipt = make("same-text");
    const plain = { ...receipt, id: "ordinary", pending: true, systemPayload: undefined };
    expect(appendAndSortMessages([plain], receipt, false)).toEqual([plain, receipt]);
  });
});
