"use client";

import { useEffect, useState, type RefObject } from "react";

const waiting = new Map<Element, () => void>();
let observer: IntersectionObserver | undefined;

/** Share one observer; retain a loaded avatar when its row leaves the viewport. */
export function watchMediaNearViewport(element: Element, ready: () => void) {
  if (typeof IntersectionObserver === "undefined") { ready(); return () => {}; }
  observer ??= new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const notify = waiting.get(entry.target);
      waiting.delete(entry.target);
      observer?.unobserve(entry.target);
      notify?.();
    }
    if (!waiting.size) { observer?.disconnect(); observer = undefined; }
  }, { rootMargin: "320px" });
  waiting.set(element, ready);
  observer.observe(element);
  return () => {
    waiting.delete(element);
    observer?.unobserve(element);
    if (!waiting.size) { observer?.disconnect(); observer = undefined; }
  };
}

export function useMediaNearViewport(ref: RefObject<HTMLElement | null>, enabled = true) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!enabled || ready || !ref.current) return;
    return watchMediaNearViewport(ref.current, () => setReady(true));
  }, [enabled, ready, ref]);
  return !enabled || ready;
}
