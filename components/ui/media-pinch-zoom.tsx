"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.25;

/**
 * Lightweight pointer-based pinch-to-zoom & pan wrapper for mobile photos and videos.
 * Direct DOM transforms (zero React re-renders during gestures).
 */
export function MediaPinchZoom({
  resetKey,
  onZoomChange,
  onTap,
  className,
  children,
}: {
  resetKey?: string | null;
  onZoomChange?: (zoomed: boolean) => void;
  onTap?: (event: React.PointerEvent<HTMLDivElement>) => void;
  className?: string;
  children: ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const stateRef = useRef({
    scale: 1,
    x: 0,
    y: 0,
    pinching: false,
    panning: false,
    moved: false,
    downX: 0,
    downY: 0,
    lastTapTs: 0,
    lastTapX: 0,
    lastTapY: 0,
    startDist: 0,
    startScale: 1,
    startX: 0,
    startY: 0,
    startMidX: 0,
    startMidY: 0,
    zoomedReported: false,
  });

  const apply = (animate = false) => {
    const el = contentRef.current;
    if (!el) return;
    const st = stateRef.current;
    el.style.transition = animate ? "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)" : "none";
    el.style.transform = `translate3d(${st.x.toFixed(2)}px, ${st.y.toFixed(2)}px, 0) scale(${st.scale.toFixed(4)})`;
    const isZoomed = st.scale > 1.02;
    if (isZoomed !== st.zoomedReported) {
      st.zoomedReported = isZoomed;
      onZoomChange?.(isZoomed);
    }
  };

  const clampOffsets = (scale: number, x: number, y: number) => {
    const host = hostRef.current;
    if (!host || scale <= 1) return { x: 0, y: 0 };
    const maxX = ((scale - 1) * host.clientWidth) / 2;
    const maxY = ((scale - 1) * host.clientHeight) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  useEffect(() => {
    const st = stateRef.current;
    st.scale = 1;
    st.x = 0;
    st.y = 0;
    st.pinching = false;
    st.panning = false;
    pointers.current.clear();
    apply(false);
  }, [resetKey]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const st = stateRef.current;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [p1, p2] = Array.from(pointers.current.values());
      st.pinching = true;
      st.panning = false;
      st.moved = true;
      st.startDist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      st.startScale = st.scale;
      st.startX = st.x;
      st.startY = st.y;
      st.startMidX = (p1.x + p2.x) / 2;
      st.startMidY = (p1.y + p2.y) / 2;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      return;
    }
    if (pointers.current.size === 1) {
      st.downX = event.clientX;
      st.downY = event.clientY;
      st.moved = false;
      st.startX = st.x;
      st.startY = st.y;
      if (st.scale > 1.02) {
        st.panning = true;
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const st = stateRef.current;
    if (pointers.current.size >= 2 && st.pinching) {
      const [p1, p2] = Array.from(pointers.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const rawScale = st.startScale * (dist / st.startDist);
      const scale = Math.max(0.85, Math.min(MAX_SCALE + 0.5, rawScale));
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const nextX = st.startX + (midX - st.startMidX);
      const nextY = st.startY + (midY - st.startMidY);
      st.scale = scale;
      st.x = nextX;
      st.y = nextY;
      apply(false);
      return;
    }
    if (st.panning && st.scale > 1.02) {
      const dx = event.clientX - st.downX;
      const dy = event.clientY - st.downY;
      if (Math.hypot(dx, dy) > 5) st.moved = true;
      const clamped = clampOffsets(st.scale, st.startX + dx, st.startY + dy);
      st.x = clamped.x;
      st.y = clamped.y;
      apply(false);
    } else if (Math.hypot(event.clientX - st.downX, event.clientY - st.downY) > 8) {
      st.moved = true;
    }
  };

  const finishPointer = (event: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const hadPointer = pointers.current.delete(event.pointerId);
    if (!hadPointer) return;
    const st = stateRef.current;
    if (pointers.current.size < 2 && st.pinching) {
      st.pinching = false;
      const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, st.scale));
      st.scale = nextScale;
      const clamped = clampOffsets(nextScale, st.x, st.y);
      st.x = clamped.x;
      st.y = clamped.y;
      apply(true);
      if (pointers.current.size === 1 && nextScale > 1.02) {
        const [remaining] = Array.from(pointers.current.values());
        st.downX = remaining.x;
        st.downY = remaining.y;
        st.startX = st.x;
        st.startY = st.y;
        st.panning = true;
      }
      return;
    }
    if (pointers.current.size === 0) {
      const wasMoved = st.moved;
      st.panning = false;
      if (st.scale < 1.02) {
        st.scale = 1;
        st.x = 0;
        st.y = 0;
        apply(true);
      }
      if (!cancelled && !wasMoved) {
        const now = performance.now();
        if (
          event.pointerType === "touch" &&
          now - st.lastTapTs < 260 &&
          Math.hypot(event.clientX - st.lastTapX, event.clientY - st.lastTapY) < 28
        ) {
          st.lastTapTs = 0;
          if (st.scale > 1.05) {
            st.scale = 1;
            st.x = 0;
            st.y = 0;
          } else {
            const host = hostRef.current;
            const rect = host?.getBoundingClientRect();
            const offsetX = rect ? rect.left + rect.width / 2 - event.clientX : 0;
            const offsetY = rect ? rect.top + rect.height / 2 - event.clientY : 0;
            st.scale = DOUBLE_TAP_SCALE;
            const clamped = clampOffsets(st.scale, offsetX * 1.1, offsetY * 1.1);
            st.x = clamped.x;
            st.y = clamped.y;
          }
          apply(true);
          return;
        }
        st.lastTapTs = now;
        st.lastTapX = event.clientX;
        st.lastTapY = event.clientY;
        onTap?.(event);
      }
    }
  };

  return (
    <div
      ref={hostRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={e => finishPointer(e, false)}
      onPointerCancel={e => finishPointer(e, true)}
      onLostPointerCapture={e => finishPointer(e, true)}
      className={cn("relative flex h-full w-full items-center justify-center touch-none select-none", className)}
    >
      <div
        ref={contentRef}
        className="flex h-full w-full items-center justify-center will-change-transform"
        style={{ transformOrigin: "center center" }}
      >
        {children}
      </div>
    </div>
  );
}
