import { expect, it } from "vitest";
import { findStartIndex, historyPrefetchDistance, messageVirtualRange, readingScrollDelta } from "./virtualization";
import { MESSAGE_ROW_GAP } from "./config";

function history(count: number, size = 40) {
  return { offsets: Array.from({ length: count }, (_, i) => i * (size + MESSAGE_ROW_GAP)), sizes: Array(count).fill(size) };
}

it("keeps the rendered window bounded after the history shrinks under the viewport", () => {
  const { offsets, sizes } = history(10_000);
  expect(findStartIndex(offsets, sizes, 9_000_000)).toBe(9999);
  const window = messageVirtualRange(offsets, sizes, 9_000_000, 800, 0, 5);
  expect(window).toEqual({ start: 9998, end: 9999 });
});

it("subtracts community banners and vertical alignment before locating rows", () => {
  const { offsets, sizes } = history(1000);
  expect(messageVirtualRange(offsets, sizes, 5000, 800, 3000, 4))
    .toEqual(messageVirtualRange(offsets, sizes, 2000, 800, 0, 4));
});

it("covers every visible row and pixel overscan for variable height messages", () => {
  const sizes = Array.from({ length: 2000 }, (_, i) => 18 + i % 17 * 23);
  const offsets: number[] = []; let top = 0;
  for (const height of sizes) { offsets.push(top); top += height + MESSAGE_ROW_GAP; }
  for (let scrollTop = 0; scrollTop < top; scrollTop += 777) {
    const range = messageVirtualRange(offsets, sizes, scrollTop + 500, 900, 500, 2);
    for (let index = 0; index < sizes.length; index++) {
      if (offsets[index] + sizes[index] > scrollTop && offsets[index] < scrollTop + 900) {
        expect(index).toBeGreaterThanOrEqual(range.start); expect(index).toBeLessThanOrEqual(range.end);
      }
    }
  }
});

it("keeps oversized gifts from ballooning the overscan window", () => {
  const { offsets, sizes } = history(10_000, 226);
  for (const top of [0, 3600, 68222, 400_023]) {
    const range = messageVirtualRange(offsets, sizes, top, 840, 0, 14);
    expect(range.end - range.start + 1).toBeLessThanOrEqual(10);
  }
  expect(historyPrefetchDistance(250)).toBe(800);
  expect(historyPrefetchDistance(800)).toBe(1200);
  expect(historyPrefetchDistance(1600)).toBe(1800);
});

it("handles empty, hidden and short conversations", () => {
  expect(messageVirtualRange([], [], 0, 800, 100, 5)).toEqual({ start: 0, end: -1 });
  expect(messageVirtualRange([0], [0], 0, 0, 0, 5)).toEqual({ start: 0, end: -1 });
  expect(messageVirtualRange([0, 0, 40], [0, 35, 40], 0, 800, 0, 5)).toEqual({ start: 0, end: 2 });
});

it("preserves the live reading point after prepend and later measured height changes", () => {
  const messages = Array.from({length: 10}, (_, i) => ({id: String(i)}));
  const previous = { key: "chat", messages, ...history(10), contentTop: 0 };
  const next = { key: "chat", messages: [{id: "older"}, ...messages], ...history(11), contentTop: 0 };
  expect(readingScrollDelta(previous, next, 170)).toBe(40 + MESSAGE_ROW_GAP);
  const measured = { ...next, offsets: next.offsets.map((top, index) => index ? top + 90 : top) };
  expect(readingScrollDelta(next, measured, 210)).toBe(90);
  expect(readingScrollDelta(next, {...measured, key: "different"}, 210)).toBe(0);
});
