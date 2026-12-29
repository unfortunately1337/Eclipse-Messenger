import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchGiftMotion } from "./gift-motion";
import { watchAnimationVisibility } from "./use-animation-visibility";
import { suspendAnimationPlayback } from "./animation-playback-priority";

class TestNode {
  covered = false;
  constructor(public parent: TestNode | null = null) {}
  contains(other: TestNode): boolean { return other === this || Boolean(other.parent && this.contains(other.parent)); }
  closest(): TestNode | null { return this.covered ? this : this.parent?.closest() ?? null; }
}
const listeners = new Map<string, (event: Event) => void>();
const cleanup: Array<() => void> = [];
let hidden = false;
let panelChanged = () => {};
function watch(node: TestNode) {
  const changed = vi.fn();
  cleanup.push(watchAnimationVisibility(node as unknown as Element, changed));
  return changed;
}
function scroll(node: TestNode) { listeners.get("scroll")?.({ target: node } as unknown as Event); }
beforeEach(() => {
  vi.useFakeTimers(); hidden = false;
  vi.stubGlobal("Node", TestNode);
  vi.stubGlobal("document", {
    documentElement: {},
    get hidden() { return hidden; },
    addEventListener: (name: string, listener: (event: Event) => void) => listeners.set(name, listener),
    removeEventListener: (name: string) => listeners.delete(name),
  });
  vi.stubGlobal("MutationObserver", class {
    constructor(changed: () => void) { panelChanged = changed; }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private changed: (entries: Array<{ target: Element; isIntersecting: boolean; intersectionRatio: number }>) => void) {}
    observe(target: Element) { this.changed([{ target, isIntersecting: true, intersectionRatio: 1 }]); }
    unobserve() {}
    disconnect() {}
  });
});
afterEach(() => { for (const stop of cleanup.splice(0)) stop(); listeners.clear(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("independent animation panes", () => {
  it("pauses gift decorations and artwork together only in the moving pane", () => {
    const feed = new TestNode(), art = vi.fn(), toggleAttribute = vi.fn();
    const stars = Object.assign(new TestNode(feed), { toggleAttribute, removeAttribute: vi.fn() });
    cleanup.push(watchGiftMotion(stars as unknown as Element));
    cleanup.push(watchAnimationVisibility(new TestNode(feed) as unknown as Element, art, "onscreen-idle"));
    const other = watch(new TestNode());
    scroll(feed);
    vi.advanceTimersByTime(100);
    scroll(feed);
    vi.advanceTimersByTime(139);
    expect(toggleAttribute.mock.calls.map(call => call[1])).toEqual([true, false]);
    vi.advanceTimersByTime(1);
    expect(toggleAttribute.mock.calls.map(call => call[1])).toEqual([true, false, true]);
    expect(art.mock.calls).toEqual([[true], [false], [true]]);
    expect(other.mock.calls).toEqual([[true]]);
  });

  it("pauses an occluded sidebar even though it still intersects the viewport", () => {
    const pane = new TestNode(), changed = watch(new TestNode(pane));
    pane.covered = true; panelChanged();
    expect(changed.mock.calls).toEqual([[true], [false]]);
    pane.covered = false; panelChanged();
    expect(changed.mock.calls).toEqual([[true], [false], [true]]);
  });
  it("holds visible vector frames during navigation and resumes after an interrupted transition", () => {
    const changed = watch(new TestNode());
    suspendAnimationPlayback(332);
    expect(changed.mock.calls).toEqual([[true], [false]]);
    vi.advanceTimersByTime(100);
    suspendAnimationPlayback(100);
    vi.advanceTimersByTime(100);
    expect(changed.mock.calls).toEqual([[true], [false]]);
    suspendAnimationPlayback(212);
    vi.advanceTimersByTime(132);
    expect(changed.mock.calls).toEqual([[true], [false]]);
    vi.advanceTimersByTime(80);
    expect(changed.mock.calls).toEqual([[true], [false], [true]]);
  });
  it("does not resume navigation-paused media in a pane that is still scrolling", () => {
    const pane = new TestNode(), changed = watch(new TestNode(pane));
    suspendAnimationPlayback(212);
    vi.advanceTimersByTime(150);
    scroll(pane);
    vi.advanceTimersByTime(62);
    expect(changed.mock.calls).toEqual([[true], [false]]);
    vi.advanceTimersByTime(78);
    expect(changed.mock.calls).toEqual([[true], [false], [true]]);
  });
  it("only pauses media inside the pane being scrolled", () => {
    const chat = new TestNode(), profile = new TestNode();
    const chatMedia = watch(new TestNode(chat)), profileMedia = watch(new TestNode(profile));
    scroll(chat);
    expect(chatMedia.mock.calls).toEqual([[true], [false]]);
    expect(profileMedia.mock.calls).toEqual([[true]]);
    vi.advanceTimersByTime(140);
    expect(chatMedia.mock.calls).toEqual([[true], [false], [true]]);
    expect(profileMedia).toHaveBeenCalledOnce();
  });
  it("waits for both nested scroll containers to settle", () => {
    const outer = new TestNode(), inner = new TestNode(outer), changed = watch(new TestNode(inner));
    scroll(inner); vi.advanceTimersByTime(70); scroll(outer); vi.advanceTimersByTime(70);
    expect(changed.mock.calls).toEqual([[true], [false]]);
    vi.advanceTimersByTime(70);
    expect(changed.mock.calls).toEqual([[true], [false], [true]]);
  });
  it("does not briefly start newly mounted media during an ongoing scroll", () => {
    const pane = new TestNode(); watch(new TestNode(pane)); scroll(pane);
    const mounted = watch(new TestNode(pane)); expect(mounted).not.toHaveBeenCalled();
    vi.advanceTimersByTime(140); expect(mounted.mock.calls).toEqual([[true]]);
  });
  it("resumes a watched element moved to a different pane while scrolling", () => {
    const a = new TestNode(), b = new TestNode(), element = new TestNode(a), changed = watch(element);
    scroll(a); element.parent = b; vi.advanceTimersByTime(140);
    expect(changed.mock.calls).toEqual([[true], [false], [true]]);
  });
  it("still stops every pane when the page is hidden and releases pending work on cleanup", () => {
    const a = new TestNode(), b = new TestNode(), first = watch(a), second = watch(b);
    hidden = true; listeners.get("visibilitychange")?.(new Event("visibilitychange"));
    expect(first.mock.calls).toEqual([[true], [false]]); expect(second.mock.calls).toEqual([[true], [false]]);
    scroll(a);
    for (const stop of cleanup.splice(0)) stop();
    expect(vi.getTimerCount()).toBe(0); expect(listeners.size).toBe(0);
  });
});
