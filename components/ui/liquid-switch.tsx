"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import styles from "./liquid-switch.module.css";

// Unified snappy iPhone spring physics (sub-stepped so frame drops never cause jitter).
const FORCE = 520;
const SOFT = 0.78;
const BRAKE = 2 * Math.sqrt(FORCE) * SOFT;

type Dimensions = {
  trackW: number;
  trackH: number;
  pad: number;
  ballW: number;
  ballH: number;
  pressedW: number;
  pressedH: number;
};

const UNIFIED_DIMS: Dimensions = {
  trackW: 56, trackH: 28, pad: 3, ballW: 32, ballH: 22, pressedW: 44, pressedH: 31,
};
const NORMAL_DIMS = UNIFIED_DIMS;
const COMPACT_DIMS = UNIFIED_DIMS;

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

type Spring = { v: number; s: number; to: number };
function stepSpring(sp: Spring, dt: number, force = FORCE, brake = BRAKE) {
  sp.s += (sp.to - sp.v) * force * dt;
  sp.s -= sp.s * brake * dt;
  sp.v += sp.s * dt;
  if (Math.abs(sp.to - sp.v) < 0.002 && Math.abs(sp.s) < 0.002) {
    sp.v = sp.to;
    sp.s = 0;
    return false;
  }
  return true;
}

function useLiquidSwitchEngine(checked: boolean, compact: boolean) {
  const trackRef = useRef<HTMLElement | null>(null);
  const ballRef = useRef<HTMLSpanElement | null>(null);
  const insideRef = useRef<HTMLSpanElement | null>(null);
  const paintRef = useRef<HTMLSpanElement | null>(null);
  const rimRef = useRef<HTMLSpanElement | null>(null);

  const dims = compact ? COMPACT_DIMS : NORMAL_DIMS;
  const maxX = dims.trackW - dims.ballW - dims.pad * 2;
  const stateRef = useRef({
    x: { v: checked ? maxX : 0, s: 0, to: checked ? maxX : 0 } as Spring,
    press: { v: 0, s: 0, to: 0 } as Spring,
    clear: { v: 0, s: 0, to: 0 } as Spring,
    dragging: false,
    raf: 0,
    lastTs: 0,
    dims,
  });
  stateRef.current.dims = dims;

  const paint = () => {
    const ball = ballRef.current;
    const inside = insideRef.current;
    const paintEl = paintRef.current;
    const rim = rimRef.current;
    if (!ball || !inside || !paintEl || !rim) return;

    const st = stateRef.current;
    const d = st.dims;
    const travel = d.trackW - d.ballW - d.pad * 2;
    const p = Math.max(0, Math.min(1.25, st.press.v));
    const c = Math.max(0, Math.min(1, st.clear.v));

    // Velocity-based squash & stretch: faster movement = slightly wider & thinner.
    const stretch = Math.min(0.2, Math.abs(st.x.s) * 0.00052);
    const baseW = d.ballW + (d.pressedW - d.ballW) * p;
    const baseH = d.ballH + (d.pressedH - d.ballH) * p;
    const w = baseW * (1 + stretch);
    const h = baseH / (1 + stretch);

    // Keep ball center aligned along the track from left pad to right pad.
    const center = d.pad + d.ballW / 2 + st.x.v;
    const left = center - w / 2;

    ball.style.width = `${w.toFixed(2)}px`;
    ball.style.height = `${h.toFixed(2)}px`;
    ball.style.transform = `translate3d(${left.toFixed(2)}px, -50%, 0)`;

    // White paint fades away while held, exposing refractive Liquid Glass lens.
    paintEl.style.opacity = `${(1 - c * 0.94).toFixed(3)}`;
    rim.style.opacity = `${c.toFixed(3)}`;
    if (c > 0.04) ball.dataset.glass = "true";
    else delete ball.dataset.glass;

    // Inner track copy (0.8x scale centered on the track) refracts cleanly through the lens.
    const innerShift = d.trackW * 0.1 - left;
    inside.style.opacity = `${(c * 0.92).toFixed(3)}`;
    inside.style.transform = `translate3d(${innerShift.toFixed(2)}px, -50%, 0)`;
  };

  const kick = () => {
    const st = stateRef.current;
    if (prefersReducedMotion()) {
      st.x.v = st.x.to; st.x.s = 0;
      st.press.v = st.press.to; st.press.s = 0;
      st.clear.v = st.clear.to; st.clear.s = 0;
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
        const m1 = st.dragging ? false : stepSpring(st.x, dt);
        const m2 = stepSpring(st.press, dt, 620, 2 * Math.sqrt(620) * 0.78);
        const m3 = stepSpring(st.clear, dt, 580, 2 * Math.sqrt(580) * 0.9);
        moving = m1 || m2 || m3;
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

  useEffect(() => {
    const d = compact ? COMPACT_DIMS : NORMAL_DIMS;
    const travel = d.trackW - d.ballW - d.pad * 2;
    const st = stateRef.current;
    st.x.to = checked ? travel : 0;
    if (!st.dragging) kick();
  }, [checked, compact]);

  useEffect(() => {
    paint();
    return () => {
      if (stateRef.current.raf) cancelAnimationFrame(stateRef.current.raf);
      stateRef.current.raf = 0;
    };
  }, []);

  const setPressed = (down: boolean) => {
    const st = stateRef.current;
    st.press.to = down ? 1 : 0;
    st.clear.to = down ? 1 : 0;
    kick();
  };

  return { trackRef, ballRef, insideRef, paintRef, rimRef, stateRef, setPressed, paint, kick };
}

function SwitchLayers({ ballRef, insideRef, paintRef, rimRef }: {
  ballRef: React.RefObject<HTMLSpanElement | null>;
  insideRef: React.RefObject<HTMLSpanElement | null>;
  paintRef: React.RefObject<HTMLSpanElement | null>;
  rimRef: React.RefObject<HTMLSpanElement | null>;
}) {
  return (
    <span ref={ballRef} className={styles.ball}>
      <span ref={insideRef} className={styles.inside} />
      <span ref={paintRef} className={styles.paint} />
      <span ref={rimRef} className={styles.rim} />
    </span>
  );
}

/**
 * Interactive standalone iPhone Liquid Glass switch with spring physics,
 * pointerdown lens expansion, drag-to-toggle, and zero idle CPU cost.
 */
export function LiquidSwitch({
  checked,
  onChange,
  ariaLabel,
  disabled,
  compact = false,
  className,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel?: string;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const { trackRef, ballRef, insideRef, paintRef, rimRef, stateRef, setPressed, paint, kick } =
    useLiquidSwitchEngine(checked, compact);
  const dragRef = useRef<{
    id: number; startX: number; baseX: number; moved: boolean; suppressClick: boolean;
  } | null>(null);

  const onPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled || event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      id: event.pointerId,
      startX: event.clientX,
      baseX: stateRef.current.x.v,
      moved: false,
      suppressClick: false,
    };
    setPressed(true);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    if (Math.abs(dx) > 4) drag.moved = true;
    if (!drag.moved) return;
    const st = stateRef.current;
    const travel = st.dims.trackW - st.dims.ballW - st.dims.pad * 2;
    const raw = drag.baseX + dx;
    let clamped = raw;
    if (raw < 0) clamped = -5 * (1 - Math.exp(raw / 18));
    else if (raw > travel) clamped = travel + 5 * (1 - Math.exp(-(raw - travel) / 18));
    st.dragging = true;
    st.x.s = (clamped - st.x.v) * 24;
    st.x.v = clamped;
    paint();
  };

  const finishPointer = (event: React.PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const st = stateRef.current;
    const travel = st.dims.trackW - st.dims.ballW - st.dims.pad * 2;
    st.dragging = false;
    setPressed(false);
    if (!cancelled && drag.moved) {
      const next = st.x.v >= travel / 2;
      st.x.to = next ? travel : 0;
      drag.suppressClick = true;
      if (next !== checked) onChange(next);
      kick();
    } else {
      st.x.to = checked ? travel : 0;
      kick();
    }
    dragRef.current = { ...drag, id: -1 };
  };

  return (
    <button
      ref={trackRef as React.RefObject<HTMLButtonElement>}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      data-ui-switch-track
      data-liquid-switch
      data-ui-checked={Boolean(checked)}
      data-checked={Boolean(checked)}
      data-compact={compact || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={e => finishPointer(e, false)}
      onPointerCancel={e => finishPointer(e, true)}
      onLostPointerCapture={e => finishPointer(e, true)}
      onClick={() => {
        if (dragRef.current?.suppressClick) {
          dragRef.current = null;
          return;
        }
        onChange(!checked);
      }}
      className={cn(styles.track, className)}
    >
      <SwitchLayers ballRef={ballRef} insideRef={insideRef} paintRef={paintRef} rimRef={rimRef} />
    </button>
  );
}

/**
 * Visual switch indicator for rows that are themselves <button role="switch">.
 * Attaches lightweight pointer press listeners to its parent switch button so
 * holding anywhere on the row expands the thumb into a glass lens immediately.
 */
export function LiquidSwitchIndicator({
  checked,
  compact = false,
  className,
}: {
  checked: boolean;
  compact?: boolean;
  className?: string;
}) {
  const { trackRef, ballRef, insideRef, paintRef, rimRef, setPressed } =
    useLiquidSwitchEngine(checked, compact);

  useEffect(() => {
    const el = trackRef.current;
    const host = el?.closest<HTMLElement>('[role="switch"]');
    if (!host) return;
    const down = (event: PointerEvent) => {
      if (event.button !== 0 || (host as HTMLButtonElement).disabled) return;
      setPressed(true);
    };
    const up = () => setPressed(false);
    host.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      host.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [setPressed, trackRef]);

  return (
    <span
      ref={trackRef as React.RefObject<HTMLSpanElement>}
      aria-hidden="true"
      data-ui-switch-track
      data-liquid-switch
      data-ui-checked={Boolean(checked)}
      data-checked={Boolean(checked)}
      data-compact={compact || undefined}
      className={cn(styles.track, "pointer-events-none", className)}
    >
      <SwitchLayers ballRef={ballRef} insideRef={insideRef} paintRef={paintRef} rimRef={rimRef} />
    </span>
  );
}
