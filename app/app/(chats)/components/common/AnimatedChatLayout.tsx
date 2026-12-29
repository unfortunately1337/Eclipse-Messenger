"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

import { useReducedMotion } from "framer-motion";
import { NAVIGATION_EASING, NAVIGATION_TRANSITION, deferNavigationMedia } from "@/lib/client/panel-motion";

function subscribe(notify: () => void) {
  const desktop = window.matchMedia("(min-width: 768px)");
  const wide = window.matchMedia("(min-width: 1024px)");
  desktop.addEventListener("change", notify);
  wide.addEventListener("change", notify);
  return () => { desktop.removeEventListener("change", notify); wide.removeEventListener("change", notify); };
}
const screenSize = () => window.matchMedia("(min-width: 1024px)").matches ? 2 : window.matchMedia("(min-width: 768px)").matches ? 1 : 0;
const serverSize = () => -1;

/** Reflow once, then translate the conversation on the compositor. */
export function AnimatedChatLayout({ detailsOpen, children }: { detailsOpen: boolean; children: ReactNode }) {
  const size = useSyncExternalStore(subscribe, screenSize, serverSize);
  const reduced = useReducedMotion();
  const host = useRef<HTMLDivElement>(null), previousWidth = useRef(0), slide = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const scene = host.current?.querySelector<HTMLElement>("[data-chat-scene]");
    const content = scene?.querySelector<HTMLElement>("[data-chat-scene-content]");
    if (!scene || !content) return;
    const width = scene.clientWidth, before = previousWidth.current;
    previousWidth.current = width;
    if (size < 1 || reduced) { slide.current?.cancel(); slide.current = null; return; }
    if (!before || before === width) return;
    const transform = slide.current?.playState === "running" ? getComputedStyle(content).transform : "none";
    const currentX = transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m41;
    slide.current?.cancel();
    const x = (before - width) / 2 + currentX;
    deferNavigationMedia();
    content.style.willChange = "transform";
    const animation = content.animate([{ transform: `translate3d(${x}px, 0, 0)` }, { transform: "translate3d(0px, 0, 0)" }], {
      duration: NAVIGATION_TRANSITION.duration * 1000,
      easing: NAVIGATION_EASING,
    });
    const clear = () => {
      if (slide.current === animation) {
        slide.current = null;
        content.style.removeProperty("will-change");
      }
    };
    animation.onfinish = clear;
    animation.oncancel = clear;
    slide.current = animation;
  }, [detailsOpen, size, reduced]);
  useEffect(() => () => slide.current?.cancel(), []);
  const columns = size < 1 ? "minmax(0, 1fr)" : `${size === 2 ? 370 : 350}px minmax(0, 1fr) ${detailsOpen ? size === 2 ? 360 : 340 : 0}px`;
  return <div ref={host} data-chat-layout className="relative grid h-full min-h-0 md:grid-cols-[350px_minmax(0,1fr)_0px] lg:grid-cols-[370px_minmax(0,1fr)_0px]"
    style={size < 0 ? undefined : { gridTemplateColumns: columns }}>
    {children}
  </div>;
}
