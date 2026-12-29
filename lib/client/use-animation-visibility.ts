"use client";

import { useEffect, useState, type RefObject } from "react";
import { isAnimationPlaybackSuspended, watchAnimationPlaybackPriority } from "./animation-playback-priority";

type VisibilityMode = "nearby" | "onscreen" | "onscreen-idle" | "gift-detail";
type WatchedElement = { mode: VisibilityMode; intersects: boolean; visible: boolean; notify: (visible: boolean) => void };
const watched = new Map<Element, WatchedElement>();
const observers = new Map<VisibilityMode, IntersectionObserver>();
let panelObserver: MutationObserver | null = null;
let stopPlaybackPriority: (() => void) | undefined;
const scrollEnds = new Map<Node, ReturnType<typeof setTimeout>>();
function isScrolling(element: Element) {
  for (const container of scrollEnds.keys()) if (container.contains(element)) return true;
  return false;
}
function canPlay(element: Element, intersects: boolean, mode: VisibilityMode, economy = document.documentElement.dataset?.economy === "true") {
  return intersects && !(economy &&
    (element.closest("[data-chat-preview-video]") ||
      (element.closest("[data-avatar-video], [data-inline-emoji], [data-emoji-status-badge]") && !element.closest("[data-profile-surface]")))) && !document.hidden && !isAnimationPlaybackSuspended() && (mode === "onscreen" || !isScrolling(element))
    && !element.closest('[data-panel-covered="true"], [inert], [hidden]');
}
function refreshContainer(container: Node) {
  const economy = document.documentElement.dataset?.economy === "true";
  for (const [element, entry] of watched) {
    if (entry.visible && entry.mode !== "onscreen" && container.contains(element)) updateEntry(entry, canPlay(element, entry.intersects, entry.mode, economy));
  }
}
function onScroll(event: Event) {
  const container = event.target;
  if (!(container instanceof Node)) return;
  const previous = scrollEnds.get(container);
  if (previous !== undefined) clearTimeout(previous);
  scrollEnds.set(container, setTimeout(() => {
    scrollEnds.delete(container);
    // A portal or responsive layout may have moved a watched element meanwhile.
    notifyVisibility();
  }, 140));
  if (previous === undefined) refreshContainer(container);
}
function notifyVisibility() {
  const economy = document.documentElement.dataset?.economy === "true";
  for (const [element, entry] of watched) updateEntry(entry, canPlay(element, entry.intersects, entry.mode, economy));
}
function updateEntry(entry: WatchedElement, visible: boolean) {
  if (entry.visible === visible) return;
  entry.visible = visible;
  entry.notify(visible);
}

/** One observer and one page-visibility listener for all animated media. */
export function watchAnimationVisibility(element: Element, notify: (visible: boolean) => void, mode: VisibilityMode = "nearby") {
    if (watched.size === 0) {
      stopPlaybackPriority = watchAnimationPlaybackPriority(notifyVisibility);
      document.addEventListener("visibilitychange", notifyVisibility);
      document.addEventListener("scroll", onScroll, {capture:true, passive:true});
      if (typeof MutationObserver !== "undefined") {
        panelObserver = new MutationObserver(notifyVisibility);
        panelObserver.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["data-economy", "data-panel-covered", "inert", "hidden"] });
      }
    }
    const entry = { mode, intersects: typeof IntersectionObserver === "undefined", visible: false, notify };
    watched.set(element, entry);
    if (typeof IntersectionObserver !== "undefined") {
      // Gift art needs actual visibility, not the nearby prefetch margin used by stickers.
      let observer = observers.get(mode);
      if (!observer) {
        const threshold = mode === "gift-detail" ? .6 : .001;
        observer = new IntersectionObserver(entries => {
          for (const change of entries) {
            const current = watched.get(change.target);
            if (!current || current.mode !== mode) continue;
            current.intersects = change.isIntersecting && (mode === "nearby" || change.intersectionRatio >= threshold);
            updateEntry(current, canPlay(change.target, current.intersects, mode));
          }
        }, mode === "nearby" ? { rootMargin: "60px" } : { threshold: [0, threshold] });
        observers.set(mode, observer);
      }
      observer.observe(element);
    } else {
      updateEntry(entry, canPlay(element, true, mode));
    }
    return () => {
      observers.get(mode)?.unobserve(element);
      watched.delete(element);
      if (!watched.size) {
        stopPlaybackPriority?.(); stopPlaybackPriority = undefined;
        document.removeEventListener("visibilitychange", notifyVisibility);
        document.removeEventListener("scroll", onScroll, true);
        for (const timer of scrollEnds.values()) clearTimeout(timer);
        scrollEnds.clear();
        for (const observer of observers.values()) observer.disconnect();
        observers.clear();
        panelObserver?.disconnect();
        panelObserver = null;
      }
    };
}
export function useAnimationVisibility<T extends HTMLElement>(ref: RefObject<T | null>, enabled = true, mode: VisibilityMode = "nearby") {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element) return;
    return watchAnimationVisibility(element, setVisible, mode);
  }, [ref, enabled, mode]);
  return !enabled || visible;
}
