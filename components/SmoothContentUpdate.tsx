"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useReducedMotion } from "framer-motion";

/** Keep the live DOM/media. Measure the new content independently of the animated
 * box, so text wraps once rather than reflowing on every animation frame. */
export function SmoothContentUpdate({ revision, enabled = true, resizeWidth = false, children }: {
  revision: string; enabled?: boolean; resizeWidth?: boolean; children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const inner = useRef<HTMLDivElement>(null), last = useRef(revision), ink = useRef<Animation | null>(null);
  const lastEdit = useRef<number | null>(null);
  const bounds = useRef<{ width: number; height: number } | null>(null);
  const resizing = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const node = inner.current;
    if (!node || !enabled || reduced) return;
    // Virtual rows mount continuously. Record the browser's completed layout
    // without forcing a layout read or another render on every mount.
    const observer = new ResizeObserver(([entry]) => {
      if (!resizing.current) bounds.current = entry.contentRect;
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      resizing.current?.cancel();
      resizing.current = null;
      bounds.current = null;
    };
  }, [enabled, reduced]);
  useLayoutEffect(() => {
    if (last.current === revision) return;
    last.current = revision;
    const node = inner.current;
    const box = node?.parentElement;
    if (!enabled || reduced || !node || !box) return;
    const old = bounds.current;
    if (old) {
      // Only edits need both sizes. Keep line breaks stable during the transition.
      const from = resizing.current ? { width: box.offsetWidth - 20, height: box.offsetHeight } : old;
      resizing.current?.cancel();
      resizing.current = null;
      node.style.width = "";
      const next = { width: node.offsetWidth, height: node.offsetHeight };
      bounds.current = next;
      if (Math.abs(next.height - from.height) >= 1 || (resizeWidth && Math.abs(next.width - from.width) >= 1)) {
        if (resizeWidth) node.style.width = next.width + "px";
        const frame = (size: typeof next) => ({
          height: size.height + "px",
          ...(resizeWidth ? { width: size.width + 20 + "px" } : {}),
        });
        const animation = box.animate([frame(from), frame(next)], { duration: 220, easing: "cubic-bezier(.22,1,.36,1)" });
        resizing.current = animation;
        animation.onfinish = () => {
          if (resizing.current !== animation) return;
          node.style.width = "";
          resizing.current = null;
        };
      }
    }
    const now = performance.now(), previous = lastEdit.current;
    lastEdit.current = now;
    if (previous !== null && now - previous < 300) return; // Streamed edits retarget size without flashing ink.
    ink.current?.cancel();
    ink.current = inner.current?.animate([{ opacity: .35, transform: "translateY(3px)" }, { opacity: 1, transform: "translateY(0)" }], { duration: 200, easing: "cubic-bezier(.22,1,.36,1)" }) ?? null;
  }, [revision, enabled, reduced, resizeWidth]);
  useLayoutEffect(() => () => ink.current?.cancel(), []);
  if (!enabled || reduced) return <>{children}</>;
  return <div data-smooth-content-update
    style={{ overflow: "clip", paddingInline: 10, marginInline: -10, maxWidth: "calc(100% + 20px)" }}>
    <div ref={inner} className="flow-root">{children}</div>
  </div>;
}
