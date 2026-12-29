"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { cn } from "@/lib/utils";
import styles from "./liquid-slider.module.css";

const FORCE = 480;
const SOFT = 0.78;
const BRAKE = 2 * Math.sqrt(FORCE) * SOFT;

type Spring = { v: number; s: number; to: number };
function stepSpring(sp: Spring, dt: number, force = FORCE, brake = BRAKE) {
  sp.s += (sp.to - sp.v) * force * dt;
  sp.s -= sp.s * brake * dt;
  sp.v += sp.s * dt;
  if (Math.abs(sp.to - sp.v) < 0.0015 && Math.abs(sp.s) < 0.0015) {
    sp.v = sp.to;
    sp.s = 0;
    return false;
  }
  return true;
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export type LiquidSliderHandle = {
  /** Direct DOM progress update without triggering React re-renders (ideal for 60fps video playback). */
  setValue: (value: number, max?: number) => void;
};

export interface LiquidSliderProps {
  value?: number;
  min?: number;
  max: number;
  step?: number;
  disabled?: boolean;
  size?: "default" | "compact";
  orientation?: "horizontal" | "vertical";
  accentColor?: string;
  ariaLabel?: string;
  className?: string;
  onChange: (value: number) => void;
  onScrubStart?: () => void;
  onScrubEnd?: (value: number) => void;
  onHover?: (info: { active: boolean; x: number; width: number; ratio: number }) => void;
}

type SliderDims = { ballW: number; ballH: number; pressedW: number; pressedH: number; maxOver: number };
const DEFAULT_DIMS: SliderDims = { ballW: 28, ballH: 16, pressedW: 40, pressedH: 24, maxOver: 18 };
const COMPACT_DIMS: SliderDims = { ballW: 18, ballH: 11, pressedW: 26, pressedH: 16, maxOver: 10 };

/**
 * Lightweight iPhone-style Liquid Glass slider with elastic rubber-band edge stretch.
 * Zero Framer Motion subscriptions, zero backdrop-filter blur overhead, auto-stopping rAF loop.
 */
export const LiquidSlider = forwardRef<LiquidSliderHandle, LiquidSliderProps>(function LiquidSlider({
  value = 0,
  min = 0,
  max,
  step,
  disabled = false,
  size = "default",
  orientation = "horizontal",
  accentColor = "var(--ui-accent-solid, #8052d9)",
  ariaLabel,
  className,
  onChange,
  onScrubStart,
  onScrubEnd,
  onHover,
}, forwardedRef) {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const ballRef = useRef<HTMLSpanElement>(null);
  const paintRef = useRef<HTMLSpanElement>(null);
  const rimRef = useRef<HTMLSpanElement>(null);

  const dims = size === "compact" ? COMPACT_DIMS : DEFAULT_DIMS;
  const stRef = useRef({
    min,
    max: Math.max(min, max),
    value,
    ratio: max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0,
    width: 1,
    height: 1,
    left: 0,
    top: 0,
    orientation,
    dragging: false,
    pointerId: -1,
    over: { v: 0, s: 0, to: 0 } as Spring, // signed px rubber-band overscroll past left/right edge
    press: { v: 0, s: 0, to: 0 } as Spring,
    clear: { v: 0, s: 0, to: 0 } as Spring,
    thumbSpeed: 0,
    lastRatio: 0,
    raf: 0,
    lastTs: 0,
    dims,
  });
  stRef.current.dims = dims;
  stRef.current.min = min;
  stRef.current.orientation = orientation;

  const paint = () => {
    const st = stRef.current;
    const track = trackRef.current;
    const fill = fillRef.current;
    const ball = ballRef.current;
    const paintEl = paintRef.current;
    const rim = rimRef.current;
    if (!track || !fill || !ball || !paintEl || !rim) return;

    const d = st.dims;
    const isVertical = st.orientation === "vertical";
    const ratio = Math.max(0, Math.min(1, st.ratio));
    const over = st.over.v;
    const overAbs = Math.abs(over);
    const p = Math.max(0, Math.min(1.25, st.press.v));
    const c = Math.max(0, Math.min(1, st.clear.v));

    // Velocity squash/stretch + elastic rubber-band stretch past track edges.
    const velStretch = Math.min(0.18, Math.abs(st.thumbSpeed) * 0.0005);
    const edgeStretch = Math.min(0.26, overAbs / (d.maxOver * 2.4));
    const totalStretch = velStretch + edgeStretch;
    const baseLen = d.ballW + (d.pressedW - d.ballW) * p;
    const baseThick = d.ballH + (d.pressedH - d.ballH) * p;
    const len = baseLen * (1 + totalStretch);
    const thick = baseThick / (1 + totalStretch * 0.55);

    const axisSize = isVertical ? st.height : st.width;
    const usable = Math.max(0, axisSize - d.ballW);

    if (isVertical) {
      const centerY = st.height - d.ballW / 2 - ratio * usable + over * 0.65;
      const top = centerY - len / 2;
      ball.style.width = `${thick.toFixed(2)}px`;
      ball.style.height = `${len.toFixed(2)}px`;
      ball.style.transform = `translate3d(-50%, ${top.toFixed(2)}px, 0)`;

      if (overAbs > 0.05) {
        const sy = 1 + overAbs / Math.max(100, st.height * 1.45);
        const sx = Math.max(0.84, 1 - overAbs / 120);
        track.style.transformOrigin = over < 0 ? "center bottom" : "center top";
        track.style.transform = `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      } else {
        track.style.transform = "";
      }

      fill.style.transform = `scaleY(${ratio.toFixed(4)})`;
      if (c > 0.01) {
        const hideAlpha = Math.max(0, Math.min(1, 1 - c));
        const s0 = Math.max(0, top + 1);
        const s1 = Math.max(s0, top + 4);
        const e1 = Math.min(st.height, top + len - 1);
        const e0 = Math.min(e1, top + len - 4);
        const mask = `linear-gradient(to bottom, #000 ${s0.toFixed(1)}px, rgb(0 0 0 / ${hideAlpha.toFixed(3)}) ${s1.toFixed(1)}px, rgb(0 0 0 / ${hideAlpha.toFixed(3)}) ${e0.toFixed(1)}px, #000 ${e1.toFixed(1)}px)`;
        track.style.maskImage = mask;
        track.style.webkitMaskImage = mask;
      } else {
        track.style.maskImage = "";
        track.style.webkitMaskImage = "";
      }
    } else {
      const center = d.ballW / 2 + ratio * usable + over * 0.65;
      const left = center - len / 2;
      ball.style.width = `${len.toFixed(2)}px`;
      ball.style.height = `${thick.toFixed(2)}px`;
      ball.style.transform = `translate3d(${left.toFixed(2)}px, -50%, 0)`;

      // Subtle track rubber-band stretch anchored to the opposite edge.
      if (overAbs > 0.05) {
        const sx = 1 + overAbs / Math.max(120, st.width * 1.45);
        const sy = Math.max(0.84, 1 - overAbs / 120);
        track.style.transformOrigin = over < 0 ? "right center" : "left center";
        track.style.transform = `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      } else {
        track.style.transform = "";
      }

      fill.style.transform = `scaleX(${ratio.toFixed(4)})`;
      if (c > 0.01) {
        const hideAlpha = Math.max(0, Math.min(1, 1 - c));
        const s0 = Math.max(0, left + 1);
        const s1 = Math.max(s0, left + 4);
        const e1 = Math.min(st.width, left + len - 1);
        const e0 = Math.min(e1, left + len - 4);
        const mask = `linear-gradient(to right, #000 ${s0.toFixed(1)}px, rgb(0 0 0 / ${hideAlpha.toFixed(3)}) ${s1.toFixed(1)}px, rgb(0 0 0 / ${hideAlpha.toFixed(3)}) ${e0.toFixed(1)}px, #000 ${e1.toFixed(1)}px)`;
        track.style.maskImage = mask;
        track.style.webkitMaskImage = mask;
      } else {
        track.style.maskImage = "";
        track.style.webkitMaskImage = "";
      }
    }

    paintEl.style.opacity = `${(1 - c * 0.94).toFixed(3)}`;
    rim.style.opacity = `${c.toFixed(3)}`;
    if (c > 0.04) ball.dataset.glass = "true";
    else delete ball.dataset.glass;

    const root = rootRef.current;
    if (root) {
      root.setAttribute("aria-valuenow", String(Math.round(st.value * 100) / 100));
      root.setAttribute("aria-valuemax", String(st.max));
    }
  };

  const kick = () => {
    const st = stRef.current;
    if (prefersReducedMotion()) {
      st.over.v = st.over.to; st.over.s = 0;
      st.press.v = st.press.to; st.press.s = 0;
      st.clear.v = st.clear.to; st.clear.s = 0;
      st.thumbSpeed = 0;
      paint();
      return;
    }
    if (st.raf) return;
    st.lastTs = performance.now();
    const tick = (now: number) => {
      let remaining = Math.min(0.032, Math.max(0.001, (now - st.lastTs) / 1000));
      st.lastTs = now;
      let moving = false;
      while (remaining > 0) {
        const dt = Math.min(0.004, remaining);
        const m1 = st.dragging ? false : stepSpring(st.over, dt, 380, 2 * Math.sqrt(380) * 0.64);
        const m2 = stepSpring(st.press, dt, 620, 2 * Math.sqrt(620) * 0.78);
        const m3 = stepSpring(st.clear, dt, 580, 2 * Math.sqrt(580) * 0.9);
        st.thumbSpeed *= Math.pow(0.04, dt);
        if (Math.abs(st.thumbSpeed) < 2) st.thumbSpeed = 0;
        moving = m1 || m2 || m3 || st.thumbSpeed !== 0;
        remaining -= dt;
      }
      paint();
      if (moving) {
        st.raf = requestAnimationFrame(tick);
      } else {
        st.raf = 0;
      }
    };
    st.raf = requestAnimationFrame(tick);
  };

  const syncRect = () => {
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    stRef.current.left = rect.left;
    stRef.current.top = rect.top;
    stRef.current.width = Math.max(1, rect.width);
    stRef.current.height = Math.max(1, rect.height);
  };

  useEffect(() => {
    syncRect();
    paint();
    const el = rootRef.current;
    const ro = el && typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => { syncRect(); paint(); })
      : null;
    if (el && ro) ro.observe(el);
    return () => {
      ro?.disconnect();
      if (stRef.current.raf) cancelAnimationFrame(stRef.current.raf);
      stRef.current.raf = 0;
    };
  }, []);

  useEffect(() => {
    const st = stRef.current;
    if (st.dragging) return;
    st.max = Math.max(st.min, max);
    st.value = Math.max(st.min, Math.min(st.max, value));
    st.ratio = st.max > st.min ? (st.value - st.min) / (st.max - st.min) : 0;
    paint();
  }, [value, max, min]);

  useImperativeHandle(forwardedRef, () => ({
    setValue(nextVal: number, nextMax?: number) {
      const st = stRef.current;
      if (st.dragging) return;
      if (typeof nextMax === "number" && Number.isFinite(nextMax)) {
        st.max = Math.max(st.min, nextMax);
      }
      st.value = Math.max(st.min, Math.min(st.max, nextVal));
      st.ratio = st.max > st.min ? (st.value - st.min) / (st.max - st.min) : 0;
      paint();
    },
  }));

  const applyPointer = (clientX: number, clientY: number, emit: boolean) => {
    const st = stRef.current;
    const isVertical = st.orientation === "vertical";
    const axisSize = isVertical ? st.height : st.width;
    const raw = isVertical ? 1 - (clientY - st.top) / axisSize : (clientX - st.left) / axisSize;
    const clamped = Math.max(0, Math.min(1, raw));
    const overPx = isVertical
      ? (clientY < st.top ? clientY - st.top : clientY > st.top + st.height ? clientY - (st.top + st.height) : 0)
      : (raw < 0 ? clientX - st.left : raw > 1 ? clientX - (st.left + st.width) : 0);
    if (overPx !== 0) {
      const sign = overPx < 0 ? -1 : 1;
      st.over.v = sign * st.dims.maxOver * (1 - Math.exp(-Math.abs(overPx) / 42));
      st.over.to = st.over.v;
    } else {
      st.over.v = 0;
      st.over.to = 0;
    }
    const deltaRatio = clamped - st.lastRatio;
    st.lastRatio = clamped;
    st.thumbSpeed = Math.max(-900, Math.min(900, deltaRatio * axisSize * 22));
    st.ratio = clamped;
    st.value = st.min + clamped * (st.max - st.min);
    paint();
    if (emit) onChange(st.value);
    if (onHover) onHover({ active: true, x: clamped * axisSize, width: axisSize, ratio: clamped });
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    event.stopPropagation();
    syncRect();
    const st = stRef.current;
    st.dragging = true;
    st.pointerId = event.pointerId;
    st.lastRatio = st.ratio;
    st.press.to = 1;
    st.clear.to = 1;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    onScrubStart?.();
    applyPointer(event.clientX, event.clientY, true);
    kick();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const st = stRef.current;
    if (st.dragging && st.pointerId === event.pointerId) {
      event.stopPropagation();
      applyPointer(event.clientX, event.clientY, true);
      kick();
      return;
    }
    if (onHover && !disabled) {
      syncRect();
      const axisSize = st.orientation === "vertical" ? st.height : st.width;
      const ratio = st.orientation === "vertical"
        ? Math.max(0, Math.min(1, 1 - (event.clientY - st.top) / axisSize))
        : Math.max(0, Math.min(1, (event.clientX - st.left) / axisSize));
      onHover({ active: true, x: ratio * axisSize, width: axisSize, ratio });
    }
  };

  const finishPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    const st = stRef.current;
    if (!st.dragging || st.pointerId !== event.pointerId) return;
    st.dragging = false;
    st.pointerId = -1;
    st.over.to = 0;
    st.press.to = 0;
    st.clear.to = 0;
    onScrubEnd?.(st.value);
    kick();
  };

  const onPointerLeave = () => {
    if (!stRef.current.dragging) onHover?.({ active: false, x: 0, width: stRef.current.width, ratio: stRef.current.ratio });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const activeMax = stRef.current.max;
    if (disabled || activeMax <= min) return;
    const delta = step ?? (activeMax - min) / 20;
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") next = Math.min(activeMax, stRef.current.value + delta);
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = Math.max(min, stRef.current.value - delta);
    else if (event.key === "Home") next = min;
    else if (event.key === "End") next = activeMax;
    if (next === null) return;
    event.preventDefault();
    stRef.current.value = next;
    stRef.current.ratio = (next - min) / (activeMax - min);
    paint();
    onChange(next);
    onScrubEnd?.(next);
  };

  return (
    <div
      ref={rootRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={ariaLabel}
      aria-orientation={orientation}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value * 100) / 100}
      aria-disabled={disabled || undefined}
      data-liquid-slider
      data-orientation={orientation}
      data-size={size}
      data-disabled={disabled || undefined}
      style={{ "--sl-accent": accentColor } as React.CSSProperties}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishPointer}
      onPointerCancel={finishPointer}
      onLostPointerCapture={finishPointer}
      onPointerLeave={onPointerLeave}
      onKeyDown={onKeyDown}
      className={cn(styles.root, className)}
    >
      <div ref={trackRef} className={styles.track}>
        <div ref={fillRef} className={styles.fill} />
      </div>
      <span ref={ballRef} className={styles.ball}>
        <span ref={paintRef} className={styles.paint} />
        <span ref={rimRef} className={styles.rim} />
      </span>
    </div>
  );
});
