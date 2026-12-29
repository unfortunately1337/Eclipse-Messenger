import { beforeEach, expect, it, vi } from "vitest";
import { getChatListPayload } from "./chat-list";

const mocks = vi.hoisted(() => ({
  cache: vi.fn(),
  conversations: vi.fn(),
  query: vi.fn(),
  channelMarkers: vi.fn(),
  published: vi.fn(),
  privacy: vi.fn(),
}));

vi.mock("@/lib/server/prisma", () => ({
  prisma: {
    conversation: { findUnique: vi.fn(), findMany: mocks.conversations },
    contact: { findMany: async () => [{ peerId: "peer-0", alias: "Alias" }] },
    $queryRaw: mocks.query,
  },
}));
vi.mock("@/lib/server/redis", () => ({
  redis: { get: mocks.cache, set: vi.fn(), sadd: vi.fn(), expire: vi.fn() },
}));
vi.mock("@/lib/server/chat", () => ({
  findSavedDialog: async () => null,
  getOrCreateEclipseDialog: async () => "system",
  ECLIPSE_DIALOG_LINK: "eclipse", ECLIPSE_DIALOG_TITLE: "Eclipse",
  SAVED_DIALOG_LINK: "saved", SAVED_DIALOG_TITLE: "Saved",
}));
vi.mock("@/lib/server/chat-read-state", () => ({ getChannelReadMarkers: mocks.channelMarkers, getPublishedReadReceipts: mocks.published }));
vi.mock("@/lib/server/privacy-settings", () => ({
  getPrivacyDisplayName: (_owner: string, _peer: string, name: string) => name,
  getPrivacySettingsBatch: mocks.privacy,
}));
vi.mock("./bot-content", () => ({ readBotContent: () => null }));

const date = new Date("2026-03-01T10:00:00Z");
const earlier = new Date("2026-03-01T09:00:00Z");
beforeEach(() => {
  vi.resetAllMocks();
  mocks.cache.mockResolvedValue(null);
  mocks.privacy.mockResolvedValue(new Map([["peer-0", { showReadReceipts: true }]]));
  mocks.published.mockResolvedValue([date.toISOString()]);
  mocks.conversations.mockResolvedValue(Array.from({ length: 24 }, (_, i) => ({
    id: `direct-${i}`,
    updatedAt: new Date(date.getTime() - i * 120_000),
    participants: [
      { userId: "viewer", user: { id: "viewer" }, wallpaperUrl: "/wallpaper", wallpaperPosY: 0 },
      { userId: `peer-${i}`, user: { id: `peer-${i}`, link: `person-${i}`, displayName: "Peer" }, lastReadAt: earlier },
    ],
    messages: [{ id: `message-${i}`, createdAt: new Date(date.getTime() - i * 120_000), senderId: `peer-${i}` }],
  })));
  mocks.channelMarkers.mockImplementation(async (_userId: string, ids: string[]) => new Map(ids.map(id => [id, earlier])));
  mocks.query.mockImplementation(async (strings: TemplateStringsArray) => {
    const sql = strings.join("?");
    if (sql.includes('SELECT DISTINCT ON (m."conversationId")')) {
      return Array.from({ length: 24 }, (_, i) => ({
        conversationId: `direct-${i}`,
        id: `message-${i}`,
        createdAt: new Date(date.getTime() - i * 120_000),
        senderId: `peer-${i}`,
        cipherText: null,
        iv: null,
        encryptedKeyForSender: null,
        encryptedKeyForRecipient: null,
        isSystemMessage: false,
        systemPayload: null,
        botContentEnc: null,
      }));
    }
    if (sql.includes('FROM "ChannelSubscriber" cs')) return [
      { id: "visible-channel", link: "visible", name: "Visible", ownerId: "owner", updatedAt: new Date(date.getTime() - 60_000), lastPostText: "Post" },
      { id: "off-page-channel", link: "offpage", name: "Off page", ownerId: "owner", updatedAt: earlier },
    ];
    if (sql.includes('GROUP BY m."conversationId"')) return [{ conversationId: "direct-0", unreadCount: BigInt(7) }];
    if (sql.includes('GROUP BY cp."channelId"')) return [{ channelId: "visible-channel", unreadCount: BigInt(5) }];
    return [];
  });
});

it("queries unread counters only for the returned page and preserves participant data", async () => {
  const result = await getChatListPayload("viewer", 2, null, "session");
  expect(result.chats.map(chat => chat.link)).toEqual(["person-0", "visible"]);
  expect(result.chats[0]).toMatchObject({
    unreadCount: 7, displayName: "Alias", peerReadAt: date.toISOString(), wallpaperUrl: "/wallpaper", wallpaperPosY: 0,
  });
  expect(result.chats[1]).toMatchObject({ unreadCount: 5 });
  expect(result.hasMore).toBe(true);
  expect(mocks.channelMarkers).toHaveBeenCalledWith("viewer", ["visible-channel"]);
  const directQuery = mocks.query.mock.calls.find(([strings]) => strings.join("?").includes('GROUP BY m."conversationId"'));
  expect(directQuery?.[3].values).toEqual(["direct-0"]);
});
it("does not substitute the private cursor when an explicit receipt was never published", async () => {
  mocks.published.mockResolvedValue([null]);
  const result = await getChatListPayload("viewer", 2, null, "session");
  expect(result.chats[0]).toMatchObject({ peerReadAt: null, unreadCount: 7 });
  expect(mocks.published).toHaveBeenCalledWith("direct", [{ chatId: "direct-0", readerId: "peer-0", enabled: true }]);
});
it("removes cached public receipts after the reader disables them", async () => {
  mocks.cache.mockResolvedValue(JSON.stringify({ chats: [{ chatType: "direct", conversationId: "direct-0", peerId: "peer-0", peerReadAt: date.toISOString() }], hasMore: false, nextCursor: null }));
  mocks.privacy.mockResolvedValue(new Map([["peer-0", { showReadReceipts: false }]]));
  mocks.published.mockResolvedValue([null]);
  const result = await getChatListPayload("viewer", 3, null, "session");
  expect(result.chats[0]).toMatchObject({ peerReadAt: null });
  expect(mocks.published).toHaveBeenCalledWith("direct", [{ chatId: "direct-0", readerId: "peer-0", enabled: false }]);
  expect(mocks.cache).toHaveBeenCalledWith("chats:list:v5:viewer:3:root:session");
});
it("a cached value is not a fallback when a public receipt has expired", async () => {
  mocks.cache.mockResolvedValue(JSON.stringify({ chats: [{ chatType: "direct", conversationId: "direct-0", peerId: "peer-0", peerReadAt: date.toISOString() }], hasMore: false, nextCursor: null }));
  mocks.published.mockResolvedValue([null]);
  expect((await getChatListPayload("viewer", 3, null, "session")).chats[0]).toMatchObject({ peerReadAt: null });
});

it("skips sorting and database reads on a valid cache hit", async () => {
  const payload = { chats: [], hasMore: false, nextCursor: null };
  mocks.cache.mockResolvedValue(JSON.stringify(payload));
  expect(await getChatListPayload("viewer", 3, null, "session")).toEqual(payload);
  expect(mocks.query).not.toHaveBeenCalled();
  expect(mocks.conversations).not.toHaveBeenCalled();
});

it("lists an inactive direct conversation without consulting retired deadlines or old cache entries", async () => {
  // The retired feature might have cached an empty page or stored an expired timer.
  const oldCacheKey = "chats:list:v4:viewer:3:root:session";
  const oldDeadlineKey = "privacy:auto-delete-chat:viewer:direct-0";
  mocks.cache.mockImplementation(async (key: string) => {
    if (key === oldCacheKey) return JSON.stringify({ chats: [], hasMore: false, nextCursor: null });
    if (key === oldDeadlineKey) return "1";
    return null;
  });
  const result = await getChatListPayload("viewer", 3, null, "session");
  expect(result.chats).toContainEqual(expect.objectContaining({ link: "person-0", unreadCount: 7 }));
  expect(mocks.cache).toHaveBeenCalledWith("chats:list:v5:viewer:3:root:session");
  expect(mocks.cache).not.toHaveBeenCalledWith(oldCacheKey);
  expect(mocks.cache).not.toHaveBeenCalledWith(oldDeadlineKey);
});

it("omits direct conversations when all messages are hidden for the viewer", async () => {
  mocks.query.mockImplementation(async (strings: TemplateStringsArray) => {
    const sql = strings.join("?");
    if (sql.includes('SELECT DISTINCT ON (m."conversationId")')) {
      return [{
        conversationId: "direct-1",
        id: "message-1",
        createdAt: new Date(date.getTime() - 120_000),
        senderId: "peer-1",
        cipherText: null,
        iv: null,
        encryptedKeyForSender: null,
        encryptedKeyForRecipient: null,
        isSystemMessage: false,
        systemPayload: null,
        botContentEnc: null,
      }];
    }
    return [];
  });
  const result = await getChatListPayload("viewer", 5, null, "session");
  expect(result.chats.map(chat => chat.link)).toEqual(["person-1"]);
});
