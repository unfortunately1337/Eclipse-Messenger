import "fake-indexeddb/auto";
import { beforeEach, expect, it, vi } from "vitest";
import type { DecryptedMessage } from "@/app/app/(chats)/types";
import { clearFailedMessages, peekFailedMessages, readFailedMessages, removeFailedMessage, saveFailedMessage } from "./failed-message-store";
const message: DecryptedMessage = { id: "retry-id", localId: "retry-id", senderId: "alice", text: "pending payload", createdAt: "2026-11-11T00:00:00Z", pending: false, sendFailure: { kind: "rate_limit", retryAt: 6000 } };
beforeEach(clearFailedMessages);
it("makes a failed message available synchronously before persistence finishes", async () => {
  const write = saveFailedMessage("alice", "direct:bob", message);
  expect(peekFailedMessages("alice", "direct:bob")).toEqual([message]);
  expect(peekFailedMessages("bob", "direct:bob")).toEqual([]);
  const remove = removeFailedMessage(message.id);
  expect(peekFailedMessages("alice", "direct:bob")).toEqual([]);
  await Promise.all([write, remove]);
});
it("warms persisted failures once for all of an account's chats", async () => {
  await saveFailedMessage("alice", "direct:bob", message);
  await saveFailedMessage("alice", "group:team", { ...message, id: "team-draft" });
  vi.resetModules();
  const restored = await import("./failed-message-store");
  expect(restored.peekFailedMessages("alice", "direct:bob")).toEqual([]);
  await restored.warmFailedMessages("alice");
  expect(restored.peekFailedMessages("alice", "direct:bob")).toEqual([message]);
  expect(restored.peekFailedMessages("alice", "group:team")[0]?.id).toBe("team-draft");
  await restored.clearFailedMessages();
});
it("restores the original payload and id only in the owning account and conversation", async () => {
  await saveFailedMessage("alice", "direct:bob", message);
  expect(await readFailedMessages("alice", "direct:bob")).toEqual([message]);
  expect(await readFailedMessages("bob", "direct:bob")).toEqual([]);
  expect(await readFailedMessages("alice", "group:bob")).toEqual([]);
  await removeFailedMessage(message.id);
  expect(await readFailedMessages("alice", "direct:bob")).toEqual([]);
});
it("keeps secret chat content out of the general failed message store", async () => {
  await saveFailedMessage("alice", "direct:secret-one", message);
  expect(await readFailedMessages("alice", "direct:secret-one")).toEqual([]);
});
it("removes persisted drafts on logout/cache clearing", async () => {
  await saveFailedMessage("alice", "direct:bob", message);
  await clearFailedMessages();
  expect(await readFailedMessages("alice", "direct:bob")).toEqual([]);
});
it("cannot resurrect a failed draft when deletion races its persistence", async () => {
  const write = saveFailedMessage("alice", "direct:bob", message);
  const remove = removeFailedMessage(message.id);
  await Promise.all([write, remove]);
  expect(await readFailedMessages("alice", "direct:bob")).toEqual([]);
});
it("finishes old writes before clearing and preserves saves started after clearing", async () => {
  const write = saveFailedMessage("alice", "direct:bob", message);
  const clear = clearFailedMessages();
  const next = saveFailedMessage("bob", "direct:alice", { ...message, id: "bob-message", senderId: "bob" });
  await Promise.all([write, clear, next]);
  expect(await readFailedMessages("alice", "direct:bob")).toEqual([]);
  expect(await readFailedMessages("bob", "direct:alice")).toHaveLength(1);
});

const queued = { ...message, pending: true, sendFailure: undefined };
const wire = JSON.stringify({ clientMessageId: message.id, cipherText: "test" });

it("does not deliver an entry removed by the previous lock owner in another tab", async () => {
  await saveFailedMessage("alice", "direct:bob", queued, wire);
  vi.resetModules();
  const nextTab = await import("./failed-message-store");
  await nextTab.warmFailedMessages("alice");
  await removeFailedMessage(message.id);
  expect(await nextTab.queuedMessages("alice")).toEqual([]);
  expect(nextTab.peekFailedMessages("alice", "direct:bob")).toEqual([]);
  expect(nextTab.peekOutgoingMessage(message.id)).toBeUndefined();
});

it("picks up new pending entries and manual failures after another tab changes them", async () => {
  vi.resetModules();
  const nextTab = await import("./failed-message-store");
  await nextTab.warmFailedMessages("alice");
  await saveFailedMessage("alice", "direct:bob", queued, wire);
  expect(await nextTab.queuedMessages("alice")).toMatchObject([{ messageId: message.id, wire }]);
  await saveFailedMessage("alice", "direct:bob", message);
  expect(await nextTab.queuedMessages("alice")).toEqual([]);
  expect(nextTab.peekFailedMessages("alice", "direct:bob")).toEqual([message]);
  expect(nextTab.peekOutgoingMessage(message.id)).toEqual(message);
});

it("keeps local changes when storage reads overlap a cancellation and replacement", async () => {
  await saveFailedMessage("alice", "direct:bob", queued, wire);
  vi.resetModules();
  const nextTab = await import("./failed-message-store");
  const reading = nextTab.queuedMessages("alice");
  const cancel = nextTab.removeFailedMessage(message.id);
  const replace = nextTab.saveFailedMessage("alice", "direct:bob", message);
  expect(await reading).toEqual([]);
  await Promise.all([cancel, replace]);
  expect(nextTab.peekFailedMessages("alice", "direct:bob")).toEqual([message]);
});
