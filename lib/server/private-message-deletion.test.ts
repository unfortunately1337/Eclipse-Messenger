import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  find: vi.fn(), execute: vi.fn(), conversation: vi.fn(), messages: vi.fn(), invalidate: vi.fn(), event: vi.fn(),
}));
vi.mock("./chat", () => ({ ECLIPSE_DIALOG_LINK: "eclipse", SAVED_DIALOG_LINK: "saved", findDirectConversation: mock.find }));
vi.mock("./prisma", () => ({ prisma: {
  $executeRaw: mock.execute, conversation: { deleteMany: mock.conversation }, message: { deleteMany: mock.messages },
} }));
vi.mock("./chat-list", () => ({ invalidateChatListPayloadCache: mock.invalidate }));
vi.mock("./realtime", () => ({ userPrivateChannel: (id:string) => "private:" + id, triggerRealtimeEvent: mock.event }));
import { deletePrivateMessages, hideDirectMessages } from "./private-message-deletion";

const alice = { id:"a", link:"alice" };
const target = { type:"direct" as const, peer: { id:"b", link:"bob" } };
beforeEach(() => {
  vi.resetAllMocks();
  mock.find.mockResolvedValue("room");
  mock.execute.mockResolvedValue(1);
  mock.messages.mockResolvedValue({ count:1 });
  mock.conversation.mockResolvedValue({ count:1 });
  mock.invalidate.mockResolvedValue(undefined);
  mock.event.mockResolvedValue(undefined);
});

it.each(["id", null])("updates only my sessions on a one-sided removal (%s)", async id => {
  await deletePrivateMessages(alice, target, "mine", id);
  expect(mock.execute).toHaveBeenCalledOnce();
  expect(mock.conversation).not.toHaveBeenCalled();
  expect(mock.messages).not.toHaveBeenCalled();
  expect(mock.invalidate).toHaveBeenCalledWith(["a"]);
  expect(mock.event).toHaveBeenCalledOnce();
  expect(mock.event).toHaveBeenCalledWith(expect.objectContaining({
    channel:"private:a", name: id ? "message:deleted" : "chat:deleted",
    data:expect.objectContaining({ fromLink:"bob", chatType:"direct" }),
  }));
});
it("deletes only inside the resolved conversation and updates both users' devices", async () => {
  await deletePrivateMessages(alice, target, "everyone","m1");
  expect(mock.messages).toHaveBeenCalledWith({ where: {
    id:"m1", conversationId:"room", conversation:{ type:"direct", participants:{some:{ userId:"a" }} },
  } });
  expect(mock.invalidate).toHaveBeenCalledWith(["a","b"]);
  expect(mock.event.mock.calls.map(([event]) => [event.channel, event.data.fromLink, event.data.id]))
    .toEqual([["private:a","bob","m1"],["private:b","alice","m1"]]);
});
it("does not load every message to delete a whole dialog", async () => {
  await deletePrivateMessages(alice, target, "everyone", null);
  expect(mock.conversation).toHaveBeenCalledWith({ where: { id:"room", type:"direct", participants:{some:{userId:"a"}} } });
  expect(mock.event.mock.calls.map(([event]) => event.name)).toEqual(["chat:deleted","chat:deleted"]);
});
it("does not create an empty chat or signal a second removal on replay", async () => {
  mock.find.mockResolvedValue(null);
  const result = await deletePrivateMessages(alice, target, "everyone", "missing");
  expect(result.alreadyDeleted).toBe(true);
  expect(mock.messages).not.toHaveBeenCalled();
  expect(mock.event).not.toHaveBeenCalled();
});
it.each(["saved","eclipse"] as const)("removes owner-only %s messages on the first action", async type => {
  await deletePrivateMessages(alice, { type }, "mine", "m1");
  expect(mock.messages.mock.calls[0][0].where).toMatchObject({ id:"m1", conversation:{ type, ownerUserId:"a", isSystem:true } });
  expect(mock.execute).not.toHaveBeenCalled();
  expect(mock.event).toHaveBeenCalledOnce();
});
it("uses the same visibility rule for automatic deletion and explicit selection", async () => {
  await hideDirectMessages("a", "room", {ids:["m1","m2"]});
  await hideDirectMessages("a", "room", { senderId:"b", through:new Date() });
  expect(mock.execute).toHaveBeenCalledTimes(2);
  for (const [parts, ...params] of mock.execute.mock.calls) {
    expect(parts.join("")).toContain('INSERT INTO "HiddenChatMessage"');
    expect(params).toContain("room");
    expect(params).toContain("a");
  }
});
