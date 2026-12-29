import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  userFindFirst: vi.fn(),
  issueFindUnique: vi.fn(),
  queryRaw: vi.fn(),
  transaction: vi.fn(),
  showNewGifts: vi.fn(),
  readMoonWallet: vi.fn(),
  getOrCreateSaved: vi.fn(),
  invalidateChatList: vi.fn(),
  triggerRealtime: vi.fn(),
}));

vi.mock("./prisma", () => ({
  prisma: {
    user: { findUnique: mocks.userFindUnique, findFirst: mocks.userFindFirst },
    moonGiftIssue: { findUnique: mocks.issueFindUnique },
    $queryRaw: mocks.queryRaw,
    $transaction: mocks.transaction,
  },
}));
vi.mock("./privacy-settings", () => ({
  showNewGiftsInProfile: mocks.showNewGifts,
}));
vi.mock("./moon-wallet-snapshot", () => ({
  readMoonWallet: mocks.readMoonWallet,
}));
vi.mock("./chat", () => ({
  getOrCreateSavedDialogInTx: mocks.getOrCreateSaved,
  SAVED_DIALOG_LINK: "saved",
  SAVED_DIALOG_TITLE: "Избранное",
}));
vi.mock("./chat-list", () => ({
  invalidateChatListPayloadCache: mocks.invalidateChatList,
}));
vi.mock("./realtime", () => ({
  triggerRealtimeEvent: mocks.triggerRealtime,
  userPrivateChannel: (id: string) => `private-user-${id}`,
}));

import {
  WELCOME_GIFT_COUNT,
  WELCOME_GIFT_CUTOFF,
  WELCOME_GIFT_MOONS,
  canClaimWelcomeGift,
  claimWelcomeGift,
} from "./welcome-gift";

const earlyUser = {
  id: "u-early",
  createdAt: new Date(WELCOME_GIFT_CUTOFF.getTime() - 60_000),
  isBot: false,
  isSystemAccount: false,
  verified: true,
  email: "early@example.com",
  moonBalance: 100,
};

describe("welcome gift for early users", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.showNewGifts.mockResolvedValue(true);
    mocks.userFindFirst.mockResolvedValue({ id: "eclipse-sys", displayName: "Eclipse", link: "eclipse", avatarUrl: null });
    mocks.readMoonWallet.mockResolvedValue({ userId: "u-early", balance: 600, revision: "2" });
    mocks.getOrCreateSaved.mockResolvedValue("saved-conv-1");
    mocks.invalidateChatList.mockResolvedValue(undefined);
    mocks.triggerRealtime.mockResolvedValue(undefined);
  });

  it("allows eligible unclaimed early users when stock suffices", async () => {
    mocks.userFindUnique.mockResolvedValue(earlyUser);
    mocks.queryRaw.mockResolvedValue([]);
    mocks.issueFindUnique.mockResolvedValue({ issued: 16 });
    expect(await canClaimWelcomeGift("u-early")).toBe(true);
  });

  it("blocks newly registered, bot, system, unverified, and already-claimed users", async () => {
    mocks.issueFindUnique.mockResolvedValue({ issued: 16 });
    mocks.queryRaw.mockResolvedValue([]);

    for (const bad of [
      { ...earlyUser, createdAt: WELCOME_GIFT_CUTOFF },
      { ...earlyUser, isBot: true },
      { ...earlyUser, isSystemAccount: true },
      { ...earlyUser, verified: false },
      { ...earlyUser, email: null },
    ]) {
      mocks.userFindUnique.mockResolvedValue(bad);
      expect(await canClaimWelcomeGift(bad.id)).toBe(false);
    }

    mocks.userFindUnique.mockResolvedValue(earlyUser);
    mocks.queryRaw.mockResolvedValue([{ userId: "u-early" }]);
    expect(await canClaimWelcomeGift("u-early")).toBe(false);
  });

  it("rejects claim with 403 for newly registered accounts inside transaction", async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValueOnce([{ ...earlyUser, createdAt: new Date(WELCOME_GIFT_CUTOFF.getTime() + 1000) }]),
    };
    mocks.transaction.mockImplementation(fn => fn(tx));
    await expect(claimWelcomeGift("u-early")).rejects.toMatchObject({ status: 403 });
  });

  it("rejects duplicate claim with 409", async () => {
    const tx = {
      $queryRaw: vi.fn()
        .mockResolvedValueOnce([earlyUser])
        .mockResolvedValueOnce([]),
    };
    mocks.transaction.mockImplementation(fn => fn(tx));
    await expect(claimWelcomeGift("u-early")).rejects.toMatchObject({ status: 409 });
  });

  it("batches 3 greeting-free ginger-cookie gifts, creates Saved receipts, and credits 500 moons", async () => {
    const giftCreateMany = vi.fn().mockResolvedValue({ count: 3 });
    const messageCreateMany = vi.fn().mockResolvedValue({ count: 3 });
    const convUpdate = vi.fn().mockResolvedValue({ id: "saved-conv-1" });
    const tx = {
      $queryRaw: vi.fn()
        .mockResolvedValueOnce([earlyUser])
        .mockResolvedValueOnce([{ userId: "u-early" }])
        .mockResolvedValueOnce([{ issued: 19 }])
        .mockResolvedValueOnce([]),
      user: {
        update: vi.fn().mockResolvedValue({ id: "u-early" }),
      },
      moonGift: { createMany: giftCreateMany },
      message: { createMany: messageCreateMany },
      conversation: { update: convUpdate },
    };
    mocks.transaction.mockImplementation(fn => fn(tx));

    const { result, publish } = await claimWelcomeGift("u-early");
    expect(result).toMatchObject({
      claimed: true,
      moonsCredited: WELCOME_GIFT_MOONS,
      giftCount: WELCOME_GIFT_COUNT,
    });
    expect(result.giftIds).toHaveLength(3);

    const giftsArg = giftCreateMany.mock.calls[0][0].data as Array<Record<string, unknown>>;
    expect(giftsArg.map(item => item.serialNumber)).toEqual([17, 18, 19]);
    expect(giftsArg.every(item => item.kind === "ginger-cookie" && item.greeting === null && item.senderId === "eclipse-sys" && item.selfPurchase === false)).toBe(true);

    const msgsArg = messageCreateMany.mock.calls[0][0].data as Array<{ id: string; conversationId: string; senderId: string; systemPayload: { metadata: { gift: { greeting: null; selfGift: true } } } }>;
    expect(msgsArg).toHaveLength(3);
    expect(msgsArg.every((msg, idx) =>
      msg.id === `gift:${result.giftIds[idx]}` &&
      msg.conversationId === "saved-conv-1" &&
      msg.senderId === "u-early" &&
      msg.systemPayload.metadata.gift.greeting === null &&
      msg.systemPayload.metadata.gift.selfGift === true,
    )).toBe(true);

    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: "u-early" },
      data: { moonBalance: { increment: 500 } },
      select: { id: true },
    });

    await publish();
    expect(mocks.invalidateChatList).toHaveBeenCalledWith(["u-early"]);
    expect(mocks.triggerRealtime).toHaveBeenCalledTimes(3);
  });
});
