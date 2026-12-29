import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mock = vi.hoisted(() => ({ messages: vi.fn(), update: vi.fn(), grant: vi.fn(), privacy: vi.fn(), conversation: vi.fn(), publish: vi.fn(), groupMessages: vi.fn(), groupMarker: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ requireUserFromRequest: async () => ({ user: { id: "reader", link: "reader" } }) }));
vi.mock("@/lib/server/csrf", () => ({ verifyCsrf: vi.fn(), ensureCsrfCookie: vi.fn() }));
vi.mock("@/lib/server/prisma", () => ({ prisma: { user: { findUnique: async () => ({ id: "sender", link: "sender" }) }, message: { findMany: mock.messages }, group: { findFirst: async () => ({ id: "group" }) }, groupMessage: { findMany: mock.groupMessages }, $executeRaw: mock.update } }));
vi.mock("@/lib/server/presence", () => ({ grantInteractionPresence: mock.grant }));
vi.mock("@/lib/server/privacy-settings", () => ({ getPrivacySettings: mock.privacy, getPrivacyDisplayName: vi.fn() }));
vi.mock("@/lib/server/chat", () => ({ findDirectConversation: mock.conversation, SAVED_DIALOG_LINK: "saved", ECLIPSE_DIALOG_LINK: "eclipse", getOrCreateEclipseDialog: vi.fn() }));
vi.mock("@/lib/server/chat-list", () => ({ invalidateChatListPayloadCache: vi.fn() }));
vi.mock("@/lib/server/chat-read-state", () => ({ publishReadReceiptMarker: mock.publish, setGroupReadMarker: mock.groupMarker, setChannelReadMarker: vi.fn() }));
vi.mock("@/lib/server/realtime", () => ({ triggerRealtimeEvent: vi.fn(), userPrivateChannel: (id: string) => id }));
import { triggerRealtimeEvent } from "@/lib/server/realtime";
import { POST } from "./route";
const request = (chatType = "direct") => new NextRequest("http://localhost/api/realtime/read", { method: "POST", body: JSON.stringify({ link: "sender", chatType, messageIds: ["message"] }) });
const at = new Date("2026-03-01T10:00:00Z");
beforeEach(() => {
  vi.resetAllMocks(); mock.privacy.mockResolvedValue({ showReadReceipts: true }); mock.conversation.mockResolvedValue("conversation");
  mock.messages.mockResolvedValue([{ id: "message", createdAt: at }]); mock.update.mockResolvedValue(1);
  mock.groupMessages.mockResolvedValue([{ id: "message", createdAt: at, senderId: "group-sender" }]);
  mock.groupMarker.mockResolvedValue(true);
  mock.publish.mockResolvedValue(true);
});
it("only reveals the authenticated reader to the sender of validated messages", async () => {
  expect((await POST(request())).status).toBe(200);
  expect(mock.messages).toHaveBeenCalledWith({ where: { id: { in: ["message"] }, conversationId: "conversation", senderId: "sender" }, select: { id: true, createdAt: true } });
  expect(mock.grant).toHaveBeenCalledExactlyOnceWith("reader", ["sender"]);
  expect(mock.publish).toHaveBeenCalledExactlyOnceWith("direct", { chatId: "conversation", readerId: "reader", enabled: true }, at);
  expect(triggerRealtimeEvent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ channel: "sender", data: expect.objectContaining({ at: at.toISOString() }) }));
});
it("cannot gain visibility through unrelated or invented message IDs", async () => {
  mock.messages.mockResolvedValue([]); expect((await POST(request())).status).toBe(200); expect(mock.grant).not.toHaveBeenCalled();
});
it("does not prolong presence by replaying an already-read message", async () => {
  mock.update.mockResolvedValue(0); expect((await POST(request())).status).toBe(200); expect(mock.grant).not.toHaveBeenCalled();
  expect(mock.publish).not.toHaveBeenCalled();
  expect(triggerRealtimeEvent).not.toHaveBeenCalled();
});
it("does not indirectly reveal reading when read receipts are disabled", async () => {
  mock.privacy.mockResolvedValue({ showReadReceipts: false }); expect((await POST(request())).status).toBe(200);
  expect(mock.messages).toHaveBeenCalled(); expect(mock.update).toHaveBeenCalled();
  expect(mock.grant).not.toHaveBeenCalled(); expect(mock.publish).not.toHaveBeenCalled(); expect(triggerRealtimeEvent).not.toHaveBeenCalled();
});
it("does not grant status without an authorized conversation", async () => {
  mock.conversation.mockResolvedValue(null); expect((await POST(request())).status).toBe(200);
  expect(mock.messages).not.toHaveBeenCalled(); expect(mock.grant).not.toHaveBeenCalled();
});
it("keeps the mark-as-read private when the publication store is unavailable", async () => {
  mock.publish.mockResolvedValue(false);
  expect((await POST(request())).status).toBe(200);
  expect(mock.update).toHaveBeenCalled();
  expect(mock.grant).not.toHaveBeenCalled();
  expect(triggerRealtimeEvent).not.toHaveBeenCalled();
});
it("preserves group unread markers and only publishes enabled receipts to the sender", async () => {
  mock.privacy.mockResolvedValueOnce({ showReadReceipts: false });
  expect((await POST(request("group"))).status).toBe(200);
  expect(mock.groupMarker).toHaveBeenCalledWith("reader", "group", at);
  expect(mock.publish).not.toHaveBeenCalled();
  expect(triggerRealtimeEvent).not.toHaveBeenCalled();
  mock.groupMarker.mockResolvedValueOnce(false);
  expect((await POST(request("group"))).status).toBe(200);
  expect(mock.publish).not.toHaveBeenCalled();
  expect(triggerRealtimeEvent).not.toHaveBeenCalled();
  expect((await POST(request("group"))).status).toBe(200);
  expect(mock.publish).toHaveBeenCalledExactlyOnceWith("group", { chatId: "group", readerId: "reader", enabled: true }, at);
  expect(triggerRealtimeEvent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ channel: "group-sender" }));
});
