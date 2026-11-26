"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";

/** Keep the live DOM/media. Measure the new content independently of the animated
 * box, so text wraps once rather than reflowing on every animation frame. */
export function SmoothContentUpdate({ revision, enabled = true, resizeWidth = false, children }: {
  revision: string; enabled?: boolean; resizeWidth?: boolean; children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const inner = useRef<HTMLDivElement>(null), last = useRef(revision), ink = useRef<Animation | null>(null);
  const lastEdit = useRef<number | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [available, setAvailable] = useState<number>();
  useLayoutEffect(() => {
    if (!enabled || reduced || !inner.current) return;
    const node = inner.current;
    const host = node.closest<HTMLElement>("[data-message-preview-origin]");
    const boundary = host?.parentElement;
    const measureBoundary = () => {
      if (!resizeWidth || !host || !boundary) return;
      const max = getComputedStyle(host).maxWidth;
      const width = max.endsWith("%") ? boundary.clientWidth * parseFloat(max) / 100 : Math.min(boundary.clientWidth, parseFloat(max) || boundary.clientWidth);
      setAvailable(current => current === width ? current : width);
    };
    measureBoundary();
    let frame = 0;
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        if (entry.target !== node) { measureBoundary(); continue; }
        const next = { width: entry.contentRect.width, height: entry.contentRect.height };
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => setSize(current => current?.width === next.width && current.height === next.height ? current : next));
      }
    });
    observer.observe(node);
    if (resizeWidth && boundary) observer.observe(boundary);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [enabled, reduced, resizeWidth]);
  useLayoutEffect(() => {
    if (last.current === revision) return;
    last.current = revision;
    if (!enabled || reduced) return;
    const now = performance.now(), previous = lastEdit.current;
    lastEdit.current = now;
    if (previous !== null && now - previous < 300) return; // Streamed edits retarget size without flashing ink.
    ink.current?.cancel();
    ink.current = inner.current?.animate([{ opacity: .35, transform: "translateY(3px)" }, { opacity: 1, transform: "translateY(0)" }], { duration: 200, easing: "cubic-bezier(.22,1,.36,1)" }) ?? null;
  }, [revision, enabled, reduced]);
  useLayoutEffect(() => () => ink.current?.cancel(), []);
  if (!enabled || reduced) return <>{children}</>;
  return <motion.div data-smooth-content-update initial={false}
    animate={{ height: size?.height ?? "auto", ...(resizeWidth ? { width: size ? size.width + 20 : "auto" } : {}) }}
    transition={{ duration: .22, ease: [.22, 1, .36, 1] }}
    style={{ overflow: "clip", paddingInline: 10, marginInline: -10, maxWidth: "calc(100% + 20px)" }}>
    <div ref={inner} className="flow-root" style={resizeWidth ? { width: "max-content", maxWidth: available ?? "100%" } : undefined}>{children}</div>
  </motion.div>;
}
