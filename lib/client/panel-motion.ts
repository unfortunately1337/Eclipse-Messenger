import type { Variants } from "framer-motion";
import { deferAnimationMounts } from "./animation-mount-queue";
import { suspendAnimationPlayback } from "./animation-playback-priority";

export const PANEL_EASE = [0.25, 1, 0.5, 1] as const;
export const PANEL_TRANSITION = { duration: 0.19, ease: PANEL_EASE };
export const PANEL_EXIT_TRANSITION = { duration: 0.15, ease: PANEL_EASE };
// Navigation needs more than a few frames, without the overshoot of a spring.
export const NAVIGATION_TRANSITION = { duration: 0.24, ease: [0.22, 0.78, 0.25, 1] as const };
export const NAVIGATION_EXIT_TRANSITION = { ...NAVIGATION_TRANSITION, duration: 0.19 };
export const NAVIGATION_EASING = `cubic-bezier(${NAVIGATION_TRANSITION.ease.join(",")})`;
let clearMotionSurface: ReturnType<typeof setTimeout> | undefined;
let motionSurfaceUntil = 0;

export function prioritizePanelTransition(durationMs: number) {
  const duration = durationMs + 32;
  deferAnimationMounts(duration);
  suspendAnimationPlayback(duration);
  if (typeof document === "undefined") return;
  const until = Date.now() + duration;
  if (until <= motionSurfaceUntil) return;
  motionSurfaceUntil = until;
  document.documentElement.dataset.appPanelMoving = "";
  clearTimeout(clearMotionSurface);
  clearMotionSurface = setTimeout(() => {
    motionSurfaceUntil = 0;
    delete document.documentElement.dataset.appPanelMoving;
  }, duration);
}
export const deferNavigationMedia = () => prioritizePanelTransition(NAVIGATION_TRANSITION.duration * 1000);

const ANCHORED_MENU_REVEAL = {
  duration: 0.32,
  ease: [0.24, 0.72, 0.28, 1] as const,
};

export function anchoredMenuMotion(reduced: boolean | null, side: "left" | "right" | "above") {
  const folded = { transform: side === "above"
    ? "translateY(12px)"
    : `translate(${side === "left" ? -10 : 10}px, -7px) scale(.22)` };
  return {
    initial: reduced ? false as const : folded,
    animate: {
      transform: side === "above" ? "translateY(0px)" : "translate(0px, 0px) scale(1)",
      transition: reduced ? { duration: 0 } : ANCHORED_MENU_REVEAL,
    },
    exit: reduced ? { transform: "none", transition: { duration: 0 } } : { ...folded, transition: NAVIGATION_EXIT_TRANSITION },
    onAnimationStart: reduced || side === "above" ? undefined : () => prioritizePanelTransition(ANCHORED_MENU_REVEAL.duration * 1000),
  };
}

export function menuPopoverMotion(reduced: boolean | null) {
  return {
    initial: reduced ? false as const : { transform: "translateY(-5px) scale(.96)" },
    onAnimationStart: reduced ? undefined : () => prioritizePanelTransition(PANEL_TRANSITION.duration * 1000),
    animate: { transform: reduced ? "none" : "translateY(0px) scale(1)", transition: { ...PANEL_TRANSITION, duration: reduced ? 0 : PANEL_TRANSITION.duration } },
    exit: { transform: reduced ? "none" : "translateY(-4px) scale(.98)", transition: { ...PANEL_EXIT_TRANSITION, duration: reduced ? 0 : PANEL_EXIT_TRANSITION.duration } },
  };
}
export const PANEL_SUBVIEW_VARIANTS: Variants = {
  initial: (direction = "forward") => ({ transform: direction === "backward" ? "translateX(-22%)" : "translateX(100%)" }),
  animate: { transform: "none", transition: NAVIGATION_TRANSITION },
  exit: (direction = "forward") => ({ transform: direction === "backward" ? "translateX(100%)" : "translateX(-22%)", transition: NAVIGATION_TRANSITION }),
};

export function panelOverlayMotion(reduced: boolean | null, side: "right" | "left" | "bottom" = "right") {
  const offscreen = reduced ? "translateX(0px)" : side === "bottom" ? "translateY(100%)" : side === "left" ? "translateX(-100%)" : "translateX(100%)";
  return {
    initial: { transform: offscreen },
    onAnimationStart: reduced ? undefined : deferNavigationMedia,
    animate: { transform: "none", transition: { ...NAVIGATION_TRANSITION, duration: reduced ? 0 : NAVIGATION_TRANSITION.duration } },
    exit: { transform: offscreen, transition: { ...NAVIGATION_EXIT_TRANSITION, duration: reduced ? 0 : NAVIGATION_EXIT_TRANSITION.duration } },
  };
}
export type PanelOverlayMotion = ReturnType<typeof panelOverlayMotion>;

/** Profile, its editor and the root Settings drawer are reversible local navigation, not sheets. */
const LOCAL_PANEL_SWIPE_DISTANCE = 34;
const LOCAL_PANEL_SWIPE_TRANSITION = { ...NAVIGATION_TRANSITION, duration: 0.21 };
const NO_PANEL_MOTION = { duration: 0 };
const localSwipeFrom = (side: "left" | "right") =>
  `translateX(${side === "left" ? -LOCAL_PANEL_SWIPE_DISTANCE : LOCAL_PANEL_SWIPE_DISTANCE}px)`;

/** Match the chat slide on mobile. Desktop panels enter from the sidebar edge. */
export function accountPanelMotion(reduced: boolean | null, desktop: boolean) {
  return panelOverlayMotion(reduced, desktop ? "left" : "right");
}

/** The editor frame is immobile. Only its opacity and the inner page move.
 * The identically sized opaque profile stays painted behind it throughout. */
export function ownProfileEditorMotion(reduced: boolean | null) {
  const hidden = reduced ? "none" : localSwipeFrom("right");
  const transition = reduced ? NO_PANEL_MOTION : LOCAL_PANEL_SWIPE_TRANSITION;
  const frame: Variants = {
    initial: { opacity: reduced ? 1 : 0 },
    open: { opacity: 1, transition },
    closed: { opacity: 0, transition },
  };
  const content: Variants = {
    initial: { transform: hidden },
    open: { transform: "none", transition },
    closed: { transform: hidden, transition },
  };
  return {
    frame: {
      variants: frame, initial: reduced ? false as const : "initial", animate: "open", exit: "closed",
      onAnimationStart: reduced ? undefined : () => prioritizePanelTransition(LOCAL_PANEL_SWIPE_TRANSITION.duration * 1000),
    },
    content,
  };
}
