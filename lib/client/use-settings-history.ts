"use client";

import { useLayoutEffect } from "react";
import { useStableEvent } from "./use-stable-event";

type Layer = { depth: number; back: () => void };
type Slot = "profile" | "drawer" | "folders" | "wallet";

// The browser only needs an opaque position. Never persist settings drafts in history.
export function createSettingsHistory(win: Window) {
  const owner = Math.random().toString(36).slice(2);
  const layers = new Map<Slot, Layer>();
  let position = 0;
  let moving = false;
  let queued = false;
  const read = () => win.history.state?.eclipseSettings;
  const current = () => read()?.owner === owner ? read().position : 0;

  function sync() {
    queued = false;
    if (moving) return;
    const root = layers.get("drawer");
    if (!layers.size) return;
    const profile = layers.get("profile")?.depth ?? 0;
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
      win.history.pushState({ eclipseSettings: { owner, position: position + 1 } }, "");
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
    const layer = layers.get("drawer")?.depth
      ? layers.get("wallet") ?? layers.get("folders") ?? layers.get("drawer")
      : layers.get("profile");
    layer?.back();
  }

  return {
    add(slot: Slot, layer: Layer) {
      layers.set(slot, layer);
      if (layers.size === 1) win.addEventListener("popstate", pop);
      schedule();
      return () => {
        if (layers.get(slot) !== layer) return;
        layers.delete(slot);
        if (!layers.size) win.removeEventListener("popstate", pop);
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
