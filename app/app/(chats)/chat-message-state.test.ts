import { expect, it } from "vitest";
import { appendAndSortMessages, finalizeOptimisticMessage, getMessageSelectionNeighbors, mergeMessageWindow } from "./chat-message-state";
const at = "2026-11-01T00:00:00.000Z";

it("groups selected rows using absolute history indices after virtual scrolling", () => {
  const history = Array.from({ length: 200 }, (_, index) => ({ id: String(index) }));
  const selected = new Set(["148", "149", "150"]);
  // A window showing rows 149..160 still has a selected predecessor off-screen.
  expect(getMessageSelectionNeighbors(history, 149, selected)).toEqual({ previous: true, next: true });
  expect(getMessageSelectionNeighbors(history, 150, selected)).toEqual({ previous: true, next: false });
  expect(getMessageSelectionNeighbors(history, 0, selected)).toEqual({ previous: false, next: false });
  expect(getMessageSelectionNeighbors(history, 199, selected)).toEqual({ previous: false, next: false });
  expect(getMessageSelectionNeighbors([], 0, selected)).toEqual({ previous: false, next: false });
});
type Message = { id: string; createdAt: string; senderId: string; text: string; localId?: string; pending?: boolean; sendFailure?: { kind: string; retryAt: number } };
const pending: Message = { id: "optimistic:one", localId: "optimistic:one", createdAt: at, pending: true, senderId: "self", text: "😀" };
const echo: Message = { id: "server-one", createdAt: "2026-11-01T00:00:00.100Z", senderId: "self", text: "😀" };
it("keeps one stable row when a bot refresh arrives before the send response", () => {
  const merged = mergeMessageWindow([pending], [echo]);
  expect(merged).toHaveLength(1); expect(merged[0]).toMatchObject({ id: echo.id, localId: pending.localId, pending: false });
  const finalized = finalizeOptimisticMessage({ prev: merged, nextMessage: echo, optimisticMessageId: pending.id });
  expect(finalized).toHaveLength(1); expect(finalized[0].localId).toBe(pending.localId);
  expect(mergeMessageWindow(finalized, [echo])[0].localId).toBe(pending.localId);
});
it("does not re-use a single pending row for two legitimate identical sends", () => {
  const pendingTwo = { ...pending, id: "optimistic:two", localId: "optimistic:two" };
  const merged = mergeMessageWindow([pending, pendingTwo], [echo, { ...echo, id: "server-two" }]);
  expect(merged).toHaveLength(2); expect(merged.map(value => value.localId)).toEqual([pending.localId, pendingTwo.localId]);
});
it("never swallows another sender's message or an old message with the same content", () => {
  expect(mergeMessageWindow([pending], [{ ...echo, senderId: "other" }])).toHaveLength(2);
  expect(mergeMessageWindow([pending], [{ ...echo, createdAt: "2026-10-30T00:00:00.000Z" }])).toHaveLength(2);
});
it("does not mistake a restored failed draft for the confirmation of another identical send", () => {
  const failed = { ...echo, id: "failed", localId: "failed", pending: false, sendFailure: { kind: "rate_limit", retryAt: 5000 } };
  expect(mergeMessageWindow([pending], [failed])).toHaveLength(2);
  expect(appendAndSortMessages([pending], failed)).toHaveLength(2);
});
it("clears the failure marker after a manual retry is confirmed while preserving the row key", () => {
  const failed = { ...pending, pending: false, sendFailure: { kind: "rate_limit", retryAt: 5000 } };
  const confirmed = finalizeOptimisticMessage<Message>({ prev: [failed], nextMessage: echo, optimisticMessageId: failed.id });
  expect(confirmed).toHaveLength(1);
  expect(confirmed[0]).toMatchObject({ id: echo.id, localId: failed.localId, pending: false, sendFailure: undefined });
});

it("appends and inserts into chronological order without cloning other rows", () => {
  const a = { ...echo, id: "a" }, b = { ...echo, id: "b" };
  const old = { ...echo, id: "old", createdAt: at };
  expect(appendAndSortMessages([a], b)).toStrictEqual([a, b]);
  const inserted = appendAndSortMessages([a, b], old);
  expect(inserted).toStrictEqual([old, a, b]);
  expect(inserted[2]).toBe(b);
});

it("drops a realtime echo before or after the optimistic row while preserving unaffected row identity", () => {
  const before = { ...echo, id: "before" }, after = { ...echo, id: "after" };
  for (const history of [[echo, before, pending, after], [before, pending, after, echo]]) {
    const result = finalizeOptimisticMessage({ prev: history, nextMessage: echo, optimisticMessageId: pending.id });
    expect(result.map(item => item.id)).toEqual([before.id, echo.id, after.id]);
    expect(result[0]).toBe(before); expect(result[2]).toBe(after);
    expect(result[1]).toMatchObject({ localId: pending.localId, pending: false, createdAt: pending.createdAt });
  }
});

it("keeps consecutive optimistic sends in order when a realtime echo arrives before HTTP finalize with clock skew", () => {
  const first: Message = { id: "opt-1", localId: "opt-1", senderId: "self", text: "1", createdAt: "2026-11-01T00:00:10.000Z", pending: true };
  const second: Message = { id: "opt-2", localId: "opt-2", senderId: "self", text: "2", createdAt: "2026-11-01T00:00:10.001Z", pending: true };
  const third: Message = { id: "opt-3", localId: "opt-3", senderId: "self", text: "3", createdAt: "2026-11-01T00:00:10.002Z", pending: true };
  // HTTP wins for 1 and 2, realtime echo (server clock 5s behind) wins for 3, then 4 arrives.
  const after1 = finalizeOptimisticMessage({ prev: [first, second, third], nextMessage: { ...first, id: "srv-1", createdAt: "2026-11-01T00:00:05.000Z", pending: false }, optimisticMessageId: "opt-1" });
  const after2 = finalizeOptimisticMessage({ prev: after1, nextMessage: { ...second, id: "srv-2", createdAt: "2026-11-01T00:00:05.100Z", pending: false }, optimisticMessageId: "opt-2" });
  const after3 = appendAndSortMessages(after2, { id: "srv-3", senderId: "self", text: "3", createdAt: "2026-11-01T00:00:05.200Z", pending: false });
  const fourth: Message = { id: "opt-4", localId: "opt-4", senderId: "self", text: "4", createdAt: "2026-11-01T00:00:10.003Z", pending: true };
  const after4 = appendAndSortMessages(after3, fourth);
  expect(after4.map(m => m.text)).toEqual(["1", "2", "3", "4"]);
  expect(mergeMessageWindow(after4, []).map(m => m.text)).toEqual(["1", "2", "3", "4"]);
});
