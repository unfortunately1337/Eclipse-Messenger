import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { deferCacheWrite } from "./deferred-cache-write";
import { NAVIGATION_TRANSITION } from "./panel-motion";

const delay = NAVIGATION_TRANSITION.duration * 1000 + 32;
const cleanup: Array<() => void> = [];
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal("window", Object.assign(new EventTarget(), { setTimeout, clearTimeout })); });
afterEach(() => { for (const cancel of cleanup.splice(0)) cancel(); vi.useRealTimers(); vi.unstubAllGlobals(); });
it("keeps storage work outside the navigation transition and replaces stale snapshots", () => {
  const first = vi.fn(), latest = vi.fn();
  const cancel = deferCacheWrite(first); cleanup.push(cancel);
  vi.advanceTimersByTime(delay - 1); expect(first).not.toHaveBeenCalled();
  cancel(); cleanup.push(deferCacheWrite(latest));
  vi.advanceTimersByTime(delay);
  expect(first).not.toHaveBeenCalled(); expect(latest).toHaveBeenCalledOnce();
});
it("flushes exactly once when leaving, so a quick page exit preserves the snapshot", () => {
  const write = vi.fn(); cleanup.push(deferCacheWrite(write));
  window.dispatchEvent(new Event("pagehide")); vi.runAllTimers();
  expect(write).toHaveBeenCalledOnce();
});
it("never restores an old account snapshot after caches were cleared", () => {
  const write = vi.fn(); cleanup.push(deferCacheWrite(write));
  window.dispatchEvent(new Event("eclipse:caches-cleared"));
  window.dispatchEvent(new Event("pagehide")); vi.runAllTimers();
  expect(write).not.toHaveBeenCalled();
});
