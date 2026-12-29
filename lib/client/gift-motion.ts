"use client";

import { watchAnimationVisibility } from "./use-animation-visibility";

/** Keep CSS details in sync with sticker playback without React renders. */
export function watchGiftMotion(node: Element) {
  if (typeof IntersectionObserver === "undefined") return () => {};
  const stop = watchAnimationVisibility(node, running => {
    node.toggleAttribute("data-gift-motion", running);
  }, "gift-detail");
  return () => {
    stop();
    node.removeAttribute("data-gift-motion");
  };
}
