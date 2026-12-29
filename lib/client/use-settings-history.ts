"use client";

import { useLayoutEffect } from "react";
import { useStableEvent } from "./use-stable-event";

type Layer = { depth: number; back: () => void };
type Slot = "profile" | "foreign-profile" | "group-profile" | "channel-profile" | "drawer" | "folders" | "wallet";

// The browser only needs an opaque position. Never persist settings drafts in history.
export function createSettingsHistory(win: Window) {
  const owner = Math.random().toString(36).slice(2);
  const layers = new Map<Slot, Layer>();
  let position = 0;
  let moving = false;
  let queued = false;
  const read = () => win.history.state?.eclipseSettings;
  const current = () => read()?.owner === owner ? read().position : 0;
  const profileSlots = ["profile", "foreign-profile", "group-profile", "channel-profile"] as const;
  const active = (slot: Slot) => layers.get(slot)?.depth ? layers.get(slot) : undefined;
  const topLayer = () => active("drawer") ? active("wallet") ?? active("folders") ?? active("drawer") : profileSlots.map(active).find(Boolean);

  function sync() {
    queued = false;
    if (moving) return;
    const root = layers.get("drawer");
    if (!layers.size) return;
    const profile = profileSlots.reduce((total, slot) => total + (layers.get(slot)?.depth ?? 0), 0);
    const depth = profile + (!root?.depth ? 0 : root.depth
      + (layers.get("folders")?.depth ?? 0) + (layers.get("wallet")?.depth ?? 0));
    if (position && current() !== position) position = 0;
    if (depth < position) {
      // A header arrow, Save or Cancel already updated the UI.
      moving = true;
      win.history.go(depth - position);
      return;
    }
    while (position < depth) {
      win.history.pushState({ ...win.history.state, eclipseSettings: { owner, position: position + 1 } }, "");
      position++;
    }
  }

  function schedule() {
    if (queued) return;
    queued = true;
    queueMicrotask(sync);
  }

  function pop() {
    const previous = position;
    position = current();
    if (moving) {
      moving = false;
      schedule();
      return;
    }
    if (position >= previous) return;
    topLayer()?.back();
  }

  let gesture: { x: number; y: number; direction: 1 | -1 } | null = null;
  function touchStart(event: TouchEvent) {
    gesture = null;
    if (!topLayer() || event.touches.length !== 1 || moving) return;
    const { clientX: x, clientY: y } = event.touches[0];
    const direction = x <= 24 ? 1 : x >= win.innerWidth - 24 ? -1 : null;
    if (direction) gesture = { x, y, direction };
  }
  function touchMove(event: TouchEvent) {
    if (!gesture || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const dx = (touch.clientX - gesture.x) * gesture.direction;
    const dy = Math.abs(touch.clientY - gesture.y);
    if (dy > 16 && dy > dx) { gesture = null; return; }
    if (dx > 12 && dx > 1.5 * dy && event.cancelable) event.preventDefault();
  }
  function touchEnd(event: TouchEvent) {
    const start = gesture;
    gesture = null;
    if (!start || !event.changedTouches.length || moving) return;
    const touch = event.changedTouches[0];
    const dx = (touch.clientX - start.x) * start.direction;
    if (dx >= 65 && dx > 1.6 * Math.abs(touch.clientY - start.y) && position > 0) {
      if (event.cancelable) event.preventDefault();
      win.history.go(-1);
    }
  }
  function cancelGesture() { gesture = null; }

  return {
    add(slot: Slot, layer: Layer) {
      layers.set(slot, layer);
      if (layers.size === 1) {
        win.addEventListener("popstate", pop);
        win.addEventListener("touchstart", touchStart, { passive: true });
        win.addEventListener("touchmove", touchMove, { passive: false });
        win.addEventListener("touchend", touchEnd, { passive: false });
        win.addEventListener("touchcancel", cancelGesture);
      }
      schedule();
      return () => {
        if (layers.get(slot) !== layer) return;
        layers.delete(slot);
        if (!layers.size) {
          win.removeEventListener("popstate", pop);
          win.removeEventListener("touchstart", touchStart);
          win.removeEventListener("touchmove", touchMove);
          win.removeEventListener("touchend", touchEnd);
          win.removeEventListener("touchcancel", cancelGesture);
        }
        schedule();
      };
    },
  };
}

let navigation: ReturnType<typeof createSettingsHistory> | undefined;

export function useSettingsHistory(slot: Slot, depth: number, onBack: () => void) {
  const back = useStableEvent(onBack);
  useLayoutEffect(() => {
    if (!depth && slot !== "drawer" && slot !== "profile") return;
    navigation ??= createSettingsHistory(window);
    return navigation.add(slot, { depth, back });
  }, [slot, depth, back]);
}
