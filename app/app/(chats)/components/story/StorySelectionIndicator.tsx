"use client";

import { memo, useLayoutEffect, useRef } from "react";

/** One highlight per selector. Only its transform and opacity animate. */
export const StorySelectionIndicator = memo(function StorySelectionIndicator({
  value, size, className,
}: {
  value: string;
  size?: number;
  className: string;
}) {
  const marker = useRef<HTMLSpanElement>(null);
  const measure = useRef<((animate?: boolean) => void) | null>(null);

  useLayoutEffect(() => {
    const element = marker.current;
    const row = element?.parentElement;
    if (!row || !element) return;
    let position: { x: number; y: number; width: number; height: number } | null = null;
    let animation: Animation | undefined;
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

    const sync = (animate = false) => {
      const option = row.querySelector<HTMLButtonElement>("[data-story-selection-current]");
      if (!option || !option.offsetWidth || !option.offsetHeight) return;
      const width = size ?? option.offsetWidth, height = size ?? option.offsetHeight;
      const x = option.offsetLeft + (option.offsetWidth - width) / 2;
      const y = option.offsetTop + (option.offsetHeight - height) / 2;
      if (position?.x === x && position?.y === y && position.width === width && position.height === height) return;
      const previous = position;
      const rendered = animation?.playState === "running" ? new DOMMatrixReadOnly(getComputedStyle(element).transform) : null;
      animation?.cancel();
      const location = `translate3d(${x}px, ${y}px, 0)`;
      element.style.width = `${width}px`;
      element.style.height = `${height}px`;
      element.style.transform = location;
      element.style.opacity = "1";
      position = { x, y, width, height };
      if (previous && animate && !motionPreference.matches && typeof element.animate === "function") {
        const fromX = rendered?.m41 ?? previous.x, fromY = rendered?.m42 ?? previous.y;
        const fromWidth = previous.width * (rendered?.m11 ?? 1);
        const fromHeight = previous.height * (rendered?.m22 ?? 1);
        animation = element.animate([
          { transform: `translate3d(${fromX}px, ${fromY}px, 0) scale(${fromWidth / width}, ${fromHeight / height})`, opacity: .7 },
          { transform: location + " scale(1, 1)", opacity: 1 },
        ], { duration: 170, easing: "cubic-bezier(.22, 1, .36, 1)" });
      }
    };
    measure.current = sync;
    sync();
    const observer = new ResizeObserver(() => sync());
    observer.observe(row);
    if (!size) row.querySelectorAll("[data-story-selection-option]").forEach(option => observer.observe(option));
    const onMotionChange = () => { if (motionPreference.matches) animation?.cancel(); };
    motionPreference.addEventListener("change", onMotionChange);
    return () => {
      observer.disconnect();
      motionPreference.removeEventListener("change", onMotionChange);
      animation?.cancel();
      measure.current = null;
    };
  }, [size]);

  useLayoutEffect(() => measure.current?.(true), [value]);

  return <span aria-hidden="true" ref={marker} data-story-selection-indicator className={className}
    style={{ position: "absolute", left: 0, top: 0, opacity: 0, pointerEvents: "none", transformOrigin: "left top" }} />;
});
