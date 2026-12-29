import { expect, it, vi } from "vitest";
import { createHistoryPageFlight, prependHistoryMessages } from "./message-history-page";
import type { DecryptedMessage, ConversationResponse } from "../types";

const row = (id: string, day: number): DecryptedMessage => ({ id, text: id, senderId: "demo", createdAt: new Date(Date.UTC(2026, 0, day)).toISOString() });

it("coalesces overlapping callers, then aborts and starts an independent next conversation", async () => {
  const flight = createHistoryPageFlight();
  let signal: AbortSignal | undefined;
  const work = vi.fn(async (value: AbortSignal) => {
    signal = value;
    await new Promise<void>(resolve => signal?.addEventListener("abort", () => resolve(), { once: true }));
  });
  const scroll = flight.run(work);
  expect(flight.run(work)).toBe(scroll);
  await Promise.resolve();
  expect(work).toHaveBeenCalledTimes(1);
  const other = createHistoryPageFlight();
  flight.abort();
  const next = vi.fn(async (signal: AbortSignal) => expect(signal.aborted).toBe(false));
  await Promise.all([scroll, other.run(async signal => { await next(signal); })]);
  expect(signal?.aborted).toBe(true);
  expect(next).toHaveBeenCalledTimes(1);
});

it("advances with the returned cursor even for a page of locally hidden rows", async () => {
  const flight = createHistoryPageFlight();
  const before = row("latest", 20).createdAt;
  flight.advance(before, { messages: [row("newer", 14), row("older", 13)], hasMoreBefore: true } as ConversationResponse);
  expect(flight.before(before)).toBe(row("oldest", 13).createdAt);
  const work = vi.fn(async () => {});
  flight.advance(flight.before(before), { messages: [], hasMoreBefore: false } as unknown as ConversationResponse);
  await flight.run(work);
  expect(work).not.toHaveBeenCalled();
});

it("prepends without losing a concurrent message or reintroducing hidden/deleted rows", () => {
  const prev = [row("initial", 15), row("concurrent", 19)];
  const older = [row("added", 3), row("initial", 15), row("added", 3), row("blocked", 2), row("hidden", 2), row("overlap", 17)];
  const next = prependHistoryMessages(prev, older,
    rows => rows.some(row => row.id === "hidden") ? rows.filter(row => row.id !== "hidden") : rows, id => id === "blocked");
  expect(next.map(row => row.id)).toEqual(["added", "initial", "overlap", "concurrent"]);
});
