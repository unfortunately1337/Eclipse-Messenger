import { afterEach, expect, it, vi } from "vitest";
import { ApiRequestError } from "@/lib/client/api-error";
import { clearMessageCooldowns } from "@/lib/client/message-send-limit";
import { startDelivery, temporaryFailure, queueEvent } from "./offline-delivery";

const fake = vi.hoisted(() => ({ send: vi.fn(), isQueued: vi.fn(() => true), remove: vi.fn(), save: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/client/http", () => ({ apiRequest: fake.send }));
vi.mock("@/lib/client/failed-message-store", () => ({
  queuedMessages: fake.read, isQueuedMessage: fake.isQueued, removeFailedMessage: fake.remove, saveFailedMessage: fake.save,
}));
vi.mock("@/lib/client/e2ee-v3-runtime", () => ({ acknowledgeV3Outgoing: async () => {} }));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); clearMessageCooldowns(); });
it("does not automatically retry access or validation failures", () => {
  expect(temporaryFailure(new ApiRequestError("no",403))).toBe(false);
  expect(temporaryFailure(new ApiRequestError("bad",400))).toBe(false);
  expect(temporaryFailure(new ApiRequestError("down",503))).toBe(true);
});
it("resumes offline in order, preserves client IDs and skips secret chats", async () => {
  const net = { onLine: false };
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("navigator", net);
  fake.read.mockResolvedValue(["a","b","c"].map(id => ({
    messageId: id, target: id === "c" ? "direct:secret-test" : "direct:peer",
    wire: JSON.stringify({ clientMessageId: id, cipherText: "encrypted" }),
  })));
  fake.send.mockResolvedValue({message:{senderId:"me",id:"ok"}});
  const stop = startDelivery("me", () => true, vi.fn(), vi.fn());
  try {
    expect(fake.send).not.toHaveBeenCalled();
    net.onLine = true;
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(fake.remove).toHaveBeenCalledTimes(2));
    expect(fake.send.mock.calls.map(([,init]) => JSON.parse(init.body).clientMessageId)).toEqual(["a","b"]);
    expect(fake.send.mock.calls[0][1].headers["x-eclipse-queue-owner"]).toBe("me");
  } finally { stop(); }
});

function setupQueue() {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("navigator", { onLine: true });
  const rows = ["a","b","c"].map((id, i) => ({
    messageId: id, target: i === 2 ? "direct:other" : "direct:peer",
    message: { id, pending: true },
    wire: JSON.stringify({ clientMessageId: id, cipherText: "test" }),
  }));
  fake.read.mockImplementation(async () => [...rows]);
  fake.remove.mockImplementation(async (id:string) => rows.splice(rows.findIndex(row => row.messageId === id), 1));
  fake.send.mockImplementation(async (_url, init) => ({ message: { id: JSON.parse(init.body).clientMessageId, senderId: "me" } }));
  const refresh = vi.fn(), failure = vi.fn();
  const start = () => startDelivery("me", () => true, refresh, failure);
  return { rows, start, refresh, failure };
}

it("does not submit messages cancelled while a previous item was in flight", async () => {
  const { start } = setupQueue();
  fake.isQueued.mockImplementation((_account?:string,_target?:string,id?:string) => id !== "b");
  const stop = start();
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.remove.mock.calls.map(([id]) => id)).toEqual(["a","c"]);
    expect(fake.send).toHaveBeenCalledTimes(2);
  } finally { fake.isQueued.mockReturnValue(true); stop(); }
});

it("respects the account cooldown even when another send wakes up the queue", async () => {
  const { start } = setupQueue();
  fake.send.mockRejectedValueOnce(new ApiRequestError("wait",429,{code:"MESSAGE_RATE_LIMIT",scope:"account",retryAfterSeconds:8}));
  const stop = start();
  try {
    await vi.advanceTimersByTimeAsync(500);
    window.dispatchEvent(new Event(queueEvent));
    await vi.advanceTimersByTimeAsync(7499);
    expect(fake.send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fake.send).toHaveBeenCalledTimes(4);
  } finally { stop(); }
});

it("honors a chat cooldown without holding up other conversations", async () => {
  const { start } = setupQueue();
  fake.send.mockRejectedValueOnce(new ApiRequestError("wait",429,{code:"MESSAGE_RATE_LIMIT",scope:"chat",retryAfterSeconds:5}));
  const stop = start();
  try {
    await vi.advanceTimersByTimeAsync(4999);
    expect(fake.remove.mock.calls.map(([id]) => id)).toEqual(["c"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(fake.remove.mock.calls.map(([id]) => id)).toEqual(["c","a","b"]);
  } finally { stop(); }
});

it("aborts pending network work on logout and leaves no retry timer", async () => {
  const { start, failure } = setupQueue();
  fake.send.mockImplementationOnce((_url, init) => new Promise((_res, reject) => {
    init.signal?.addEventListener("abort", () => reject(new DOMException("stop", "AbortError")));
  }));
  const stop = start();
  try {
    await vi.advanceTimersByTimeAsync(0);
    window.dispatchEvent(new Event("eclipse:caches-cleared"));
    await vi.advanceTimersByTimeAsync(90000);
    expect(fake.send.mock.calls[0][1].signal?.aborted).toBe(true);
    expect(fake.send).toHaveBeenCalledOnce();
    expect(fake.save).not.toHaveBeenCalled();
    expect(failure).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  } finally { stop(); }
});

it("does not turn a successful delivery into a failed row if refreshing the UI fails", async () => {
  const { start, refresh } = setupQueue();
  refresh.mockImplementationOnce(() => { throw new Error("refresh interrupted"); });
  const stop = start();
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.remove).toHaveBeenCalledTimes(3);
    expect(fake.save).not.toHaveBeenCalled();
  } finally { stop(); }
});
