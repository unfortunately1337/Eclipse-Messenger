"use client";

import { isAnimationPlaybackSuspended, watchAnimationPlaybackPriority } from "./animation-playback-priority";

type GiftPlayback = {
  key: string;
  pending: () => boolean;
  start: (finish: () => void, mayStart: () => boolean) => (() => void);
};
type Entry = GiftPlayback & { node: HTMLElement; ratio: number };
type Run = { entry: Entry; cancel?: () => void };
type GiftViewport = { watch: (node: HTMLElement, playback: GiftPlayback) => (() => void) };

const viewports = new WeakMap<HTMLElement, GiftViewport>();
const EDGE_EPSILON = 1;
const KEEP_VISIBLE = 0.15;
const COVERED = '[data-panel-covered="true"], [inert], [hidden]';

function createViewport(root: HTMLElement): GiftViewport {
  const entries = new Map<Element, Entry>();
  const active = new Map<string, Run>();
  let disposed = false;

  function stopActive(run: Run) {
    if (active.get(run.entry.key) !== run) return;
    active.delete(run.entry.key);
    run.cancel?.();
  }

  const scene = root.closest("[data-chat-scene]") ?? root;
  const topChrome = "[data-conversation-header], [data-pinned-message-bar], #global-voice-chat-slot, #global-music-chat-slot";
  const footer = "[data-message-composer-footer]";
  const visual = window.visualViewport;
  let frame = 0;

  function scheduleRefresh() {
    if (frame || disposed) return;
    frame = window.requestAnimationFrame(() => { frame = 0; refresh(); });
  }

  function bounds() {
    const scroll = root.getBoundingClientRect();
    const left = Math.max(scroll.left + root.clientLeft, visual?.offsetLeft ?? 0);
    let top = Math.max(scroll.top + root.clientTop, visual?.offsetTop ?? 0);
    const right = Math.min(scroll.left + root.clientLeft + root.clientWidth,
      visual ? visual.offsetLeft + visual.width : document.documentElement.clientWidth);
    let bottom = Math.min(scroll.top + root.clientTop + root.clientHeight,
      visual ? visual.offsetTop + visual.height : document.documentElement.clientHeight);
    // The absolute header and composer paint over the scrollport, not beside it.
    for (const piece of scene.querySelectorAll<HTMLElement>(topChrome)) {
      const edge = piece.getBoundingClientRect();
      if (edge.height && !piece.closest(COVERED)) top = Math.max(top, edge.bottom);
    }
    const composer = scene.querySelector<HTMLElement>(footer);
    if (composer && !composer.closest(COVERED)) {
      const edge = composer.getBoundingClientRect();
      if (edge.height) bottom = Math.min(bottom, edge.top);
    }
    return { top, bottom, left, right };
  }

  function stillVisible(entry: Entry, available: ReturnType<typeof bounds>, starting: boolean) {
    if (entry.ratio <= 0 || !entry.node.isConnected || entry.node.closest(COVERED)) return false;
    const box = entry.node.getBoundingClientRect();
    const height = available.bottom - available.top;
    if (height <= 0 || box.width <= 0 || box.height <= 0) return false;
    if (!starting) {
      return Math.min(box.bottom, available.bottom) - Math.max(box.top, available.top) >= Math.min(box.height, height) * KEEP_VISIBLE
        && box.left < available.right && box.right > available.left;
    }
    if (box.left < available.left - EDGE_EPSILON || box.right > available.right + EDGE_EPSILON) return false;
    if (box.height <= height + 2 * EDGE_EPSILON) {
      return box.top >= available.top - EDGE_EPSILON && box.bottom <= available.bottom + EDGE_EPSILON;
    }
    // A very tall card cannot fit when the keyboard is up. Require the card
    // to cover the usable chat area, with its midpoint away from either edge.
    const middle = (box.top + box.bottom) / 2;
    return box.top <= available.top + EDGE_EPSILON && box.bottom >= available.bottom - EDGE_EPSILON
      && middle >= available.top + height / 4 && middle <= available.bottom - height / 4;
  }

  function refresh() {
    if (disposed) return;
    if (!active.size && ![...entries.values()].some(entry => entry.ratio > 0 && entry.pending())) return;
    const available = bounds();
    for (const run of active.values()) {
      if (document.hidden || !stillVisible(run.entry, available, run.entry.pending())) {
        stopActive(run);
        if (!run.entry.pending()) remove(run.entry);
      }
    }
    if (disposed || isAnimationPlaybackSuspended() || document.hidden) return;
    for (const entry of entries.values()) {
      if (active.has(entry.key) || !entry.pending() || !stillVisible(entry, available, true)) continue;
      const run: Run = { entry };
      active.set(entry.key, run);
      run.cancel = entry.start(() => {
        if (active.get(entry.key) !== run) return;
        stopActive(run);
        remove(entry);
        refresh();
      }, () => {
        if (active.get(entry.key) !== run) return false;
        if (!document.hidden && !isAnimationPlaybackSuspended() && stillVisible(entry, bounds(), true)) return true;
        stopActive(run);
        scheduleRefresh();
        return false;
      });
    }
  }

  const intersection = new IntersectionObserver(changes => {
    for (const change of changes) {
      const entry = entries.get(change.target);
      if (entry) entry.ratio = change.isIntersecting ? change.intersectionRatio : 0;
    }
    refresh();
  }, { root, threshold: [0, KEEP_VISIBLE, 1] });

  const attributes = typeof MutationObserver === "undefined" ? null : new MutationObserver(refresh);
  attributes?.observe(scene, { attributes: true, subtree: true, attributeFilter: ["inert", "hidden", "data-panel-covered"] });
  const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(scheduleRefresh);
  resize?.observe(root);
  for (const piece of scene.querySelectorAll(topChrome + ", " + footer)) resize?.observe(piece);
  root.addEventListener("scroll", scheduleRefresh, { passive: true });
  visual?.addEventListener("resize", scheduleRefresh);
  visual?.addEventListener("scroll", scheduleRefresh);
  document.addEventListener("visibilitychange", refresh);
  const stopPriority = watchAnimationPlaybackPriority(refresh);

  function remove(entry: Entry) {
    if (entries.get(entry.node) !== entry) return;
    const run = active.get(entry.key);
    if (run?.entry === entry) stopActive(run);
    intersection.unobserve(entry.node);
    entries.delete(entry.node);
    if (!entries.size) {
      disposed = true;
      attributes?.disconnect();
      intersection.disconnect();
      stopPriority();
      resize?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      root.removeEventListener("scroll", scheduleRefresh);
      visual?.removeEventListener("resize", scheduleRefresh);
      visual?.removeEventListener("scroll", scheduleRefresh);
      document.removeEventListener("visibilitychange", refresh);
      viewports.delete(root);
    }
  }

  return {
    watch(node, playback) {
      const entry = { ...playback, node, ratio: 0 };
      entries.set(node, entry);
      intersection.observe(node);
      return () => { remove(entry); refresh(); };
    },
  };
}

/** The poster is always available. Only arrivals meaningfully inside the chat scroller may start. */
export function watchGiftViewport(node: HTMLElement, root: HTMLElement, playback: GiftPlayback) {
  if (typeof IntersectionObserver === "undefined") return () => {};
  let viewport = viewports.get(root);
  if (!viewport) {
    viewport = createViewport(root);
    viewports.set(root, viewport);
  }
  return viewport.watch(node, playback);
}
