"use client";

import { useTheme } from "next-themes";
import { flushSync } from "react-dom";
import type { MouseEvent } from "react";
import { suspendAnimationPlayback } from "./animation-playback-priority";
import { deferAnimationMounts } from "./animation-mount-queue";

let activeTransition: ViewTransition | undefined;
let activeReveal: Animation | undefined;
let generation = 0;

/** Reveal the rendered interface itself. A solid-colour cover hides the UI on mobile. */
export function animateThemeChange(next: "light" | "dark", current: string | undefined, x: number, y: number, apply: (theme: "light" | "dark") => void) {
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
  const duration = matchMedia("(pointer: coarse)").matches ? 320 : 360;
  const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))) + 2;
  suspendAnimationPlayback(duration + 120);
  deferAnimationMounts(duration + 120);
  try {
    // Native snapshots retain text, controls and media throughout the transition.
    const transition = document.startViewTransition(commit);
    activeTransition = transition;
    void transition.ready.then(() => {
      if (id !== generation) return;
      activeReveal = document.documentElement.animate({
        clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`],
      }, { duration, easing: "cubic-bezier(.2,.7,.2,1)", pseudoElement: "::view-transition-new(root)", fill: "both" });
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
