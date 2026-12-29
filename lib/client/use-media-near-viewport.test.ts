import { afterEach, expect, it, vi } from "vitest";
import { watchMediaNearViewport } from "./use-media-near-viewport";

afterEach(() => vi.unstubAllGlobals());

it("uses one observer and starts loading only when media approaches the screen", () => {
  let deliver!: (entries: Array<{ target: Element; isIntersecting: boolean }>) => void;
  const observe = vi.fn(), unobserve = vi.fn(), disconnect = vi.fn();
  const Observer = vi.fn(function (this: object, callback: typeof deliver, options: unknown) {
    deliver = callback;
    expect(options).toEqual({ rootMargin: "320px" });
    Object.assign(this, { observe, unobserve, disconnect });
  });
  vi.stubGlobal("IntersectionObserver", Observer);
  const a = {} as Element, b = {} as Element, readyA = vi.fn(), readyB = vi.fn();
  const stopA = watchMediaNearViewport(a, readyA), stopB = watchMediaNearViewport(b, readyB);
  expect(Observer).toHaveBeenCalledOnce();
  deliver([{ target: a, isIntersecting: false }, { target: b, isIntersecting: false }]);
  expect(readyA).not.toHaveBeenCalled(); expect(readyB).not.toHaveBeenCalled();
  deliver([{ target: a, isIntersecting: true }]);
  expect(readyA).toHaveBeenCalledOnce(); expect(readyB).not.toHaveBeenCalled();
  stopA(); stopB();
  expect(disconnect).toHaveBeenCalled();
});
