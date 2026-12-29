import { describe, expect, it } from "vitest";
import type { RealtimeMessagePayload } from "../types";
import { savedGiftReceipt } from "./saved-gift-receipt";

const createdAt = "2026-01-03T08:00:00.000Z";
const receipt: RealtimeMessagePayload = {
  id: "gift:test", fromLink: "saved", chatType: "saved", conversationId: "saved-row", senderId: "owner", createdAt,
  systemPayload: {
    eventType: "gift", title: "Gift for yourself", body: "",
    metadata: { gift: { id: "test", kind: "bear", price: 15, recipientId: "owner", selfGift: true, greeting: null } },
  },
};

describe("Saved gift projection", () => {
  it("uses the persisted Saved receipt and keeps the optional note out of the chat projection", () => {
    const item = { id: "test", kind: "bear", price: 15, createdAt, displayed: false, greeting: "private" };
    const accepted = savedGiftReceipt("owner", { ...receipt, collectionGift: item } as RealtimeMessagePayload);
    expect(accepted?.conversationId).toBe("saved-row");
    expect(accepted?.message.systemPayload?.metadata?.gift?.greeting).toBeNull();
    expect(accepted?.item?.greeting).toBe("private");
  });
  it("does not accept an unrelated collection event or foreign account", () => {
    expect(savedGiftReceipt("someone-else", receipt)).toBeNull();
    const item = { id: "wrong", kind: "bear", price: 15, createdAt, displayed: false };
    expect(savedGiftReceipt("owner", { ...receipt, collectionGift: item } as RealtimeMessagePayload)?.item).toBeNull();
  });
  it("does not reinterpret direct gifts or incomplete echoes as committed Saved receipts", () => {
    for (const change of [{ chatType: "direct" }, { id: "pending" }, { conversationId: undefined }, { senderId: "foreign" }]) {
      expect(savedGiftReceipt("owner", { ...receipt, ...change } as RealtimeMessagePayload)).toBeNull();
    }
  });
});

