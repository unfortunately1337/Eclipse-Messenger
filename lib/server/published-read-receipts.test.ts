import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  values: new Map<string, string>(), get: vi.fn(), mget: vi.fn(), setIfAbsent: vi.fn(), compareAndSet: vi.fn(), expire: vi.fn(),
}));
vi.mock("@/lib/server/redis", () => ({ redis: mock }));
import { getPublishedReadReceipts, publishReadReceiptMarker, setGroupReadMarker } from "./chat-read-state";

const at = new Date("2026-03-01T10:00:00Z");
const newer = new Date("2026-03-01T11:00:00Z");
const target = { readerId: "reader", chatId: "chat", enabled: true };
beforeEach(() => {
  vi.resetAllMocks();
  mock.values.clear();
  mock.get.mockImplementation(async key => mock.values.get(key) ?? null);
  mock.mget.mockImplementation(async (...keys) => keys.map(key => mock.values.get(key) ?? null));
  mock.setIfAbsent.mockImplementation(async (key, value) => {
    if (mock.values.has(key)) return false;
    mock.values.set(key, value);
    return true;
  });
  mock.compareAndSet.mockImplementation(async (key, expected, value) => {
    if (mock.values.get(key) !== expected) return false;
    mock.values.set(key, value);
    return true;
  });
});

it("never restores a private or legacy unread cursor after re-enabling receipts", async () => {
  mock.values.set("chat:read:group:reader:chat", newer.toISOString());
  expect(await publishReadReceiptMarker("direct", { ...target, enabled: false }, newer)).toBe(false);
  expect(await getPublishedReadReceipts("direct", [target])).toEqual([null]);
  expect(await getPublishedReadReceipts("group", [target])).toEqual([null]);
  expect(await publishReadReceiptMarker("direct", target, at)).toBe(true);
  expect(await getPublishedReadReceipts("direct", [{ ...target, enabled: false }])).toEqual([null]);
  expect(await publishReadReceiptMarker("direct", { ...target, enabled: false }, newer)).toBe(false);
  expect(await getPublishedReadReceipts("direct", [target])).toEqual([at.toISOString()]);
});

it("is monotonic under two concurrent reads and separates type, reader, and conversation", async () => {
  expect(await Promise.all([publishReadReceiptMarker("direct", target, at), publishReadReceiptMarker("direct", target, newer)])).toEqual([true, true]);
  expect(await publishReadReceiptMarker("direct", target, at)).toBe(true);
  expect(await getPublishedReadReceipts("direct", [
    { ...target, enabled: false }, target, { ...target, readerId: "other" }, { ...target, chatId: "other" },
  ])).toEqual([null, newer.toISOString(), null, null]);
  expect(await getPublishedReadReceipts("group", [target])).toEqual([null]);
});
it("keeps a group unread cursor monotonic without publishing a receipt", async () => {
  expect(await setGroupReadMarker("reader", "chat", newer)).toBe(true);
  expect(await setGroupReadMarker("reader", "chat", at)).toBe(false);
  expect(mock.values.get("chat:read:group:reader:chat")).toBe(newer.toISOString());
  expect(await getPublishedReadReceipts("group", [target])).toEqual([null]);
});

it("hides markers when privacy is unavailable or the public store fails", async () => {
  expect(await getPublishedReadReceipts("direct", [{ ...target, enabled: false }])).toEqual([null]);
  expect(mock.mget).not.toHaveBeenCalled();
  mock.mget.mockRejectedValueOnce(new Error("storage offline"));
  expect(await getPublishedReadReceipts("direct", [target])).toEqual([null]);
  mock.get.mockRejectedValueOnce(new Error("storage offline"));
  expect(await publishReadReceiptMarker("direct", target, at)).toBe(false);
});
