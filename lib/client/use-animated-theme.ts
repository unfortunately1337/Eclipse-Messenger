"use client";

import { useTheme } from "next-themes";
import { flushSync } from "react-dom";
import type { MouseEvent } from "react";
import { suspendAnimationPlayback } from "./animation-playback-priority";
import { deferAnimationMounts } from "./animation-mount-queue";

let activeTransition: ViewTransition | undefined;
let activeReveal: Animation | undefined;
let generation = 0;

/** Brief compositor-only crossfade of the rendered interface. */
export function animateThemeChange(next: "light" | "dark", current: string | undefined, _x: number, _y: number, apply: (theme: "light" | "dark") => void) {
  const id = ++generation;
  activeReveal?.cancel(); activeReveal = undefined;
  activeTransition?.skipTransition(); activeTransition = undefined;
  if (next === current) return;
  let committed = false;
  const commit = () => {
    if (id !== generation || committed) return;
    flushSync(() => apply(next));
    committed = true;
  };
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    commit();
    return;
  }
  const duration = 150;
  suspendAnimationPlayback(duration + 120);
  deferAnimationMounts(duration + 120);
  try {
    // Native snapshots retain text, controls and media throughout the transition.
    const transition = document.startViewTransition(commit);
    activeTransition = transition;
    void transition.ready.then(() => {
      if (id !== generation) return;
      activeReveal = document.documentElement.animate({
        opacity: [0, 1],
      }, { duration, easing: "cubic-bezier(.2,.65,.3,1)", pseudoElement: "::view-transition-new(root)", fill: "both" });
      return activeReveal.finished;
    }).catch(() => { commit(); }).finally(() => {
      if (id === generation) { activeTransition = undefined; activeReveal?.cancel(); activeReveal = undefined; }
    });
  } catch { commit(); }
}

export function useAnimatedTheme() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  function changeTheme(next: "light" | "dark", event: MouseEvent<HTMLElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.detail ? event.clientX : bounds.left + bounds.width / 2;
    const y = event.detail ? event.clientY : bounds.top + bounds.height / 2;
    animateThemeChange(next, resolvedTheme, x, y, setTheme);
  }
  return { theme, resolvedTheme, changeTheme };
}
