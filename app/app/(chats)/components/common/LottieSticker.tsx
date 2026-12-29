"use client";

import { translate as t } from "@/lib/i18n/translate";
import React, { memo, useEffect, useLayoutEffect, useRef } from "react";
import type { AnimationItem, LottiePlayer } from "lottie-web";
import { fetchStickerAnimationData } from "@/lib/client/stickers";
import { useAnimationVisibility } from "@/lib/client/use-animation-visibility";
import { scheduleAnimationMount } from "@/lib/client/animation-mount-queue";
import { loadLottiePlayer } from "@/lib/client/lottie-player";

async function ensureLottieScript(): Promise<LottiePlayer> {
  const player = await loadLottiePlayer();
  if (!player) throw new Error(t("Lottie не инициализирован"));
  return player;
}

export async function preloadLottieSticker(src: string): Promise<void> {
  await Promise.all([ensureLottieScript(), fetchStickerAnimationData(src)]);
}

export const LottieSticker = memo(function LottieSticker({
  src, className, renderer = "svg", playing = true, deferUntilPlaying = false, style, loop = true, finalFrame = false, onReady, onComplete, onLoop, onUnavailable, pixelRatioLimit = 2, revealAfterLoad = false, retryDelay, visibleArtwork = false, pauseOnScroll = false, queueMount = false,
}: {
  src: string;
  className?: string;
  renderer?: "svg" | "canvas";
  playing?: boolean;
  deferUntilPlaying?: boolean;
  style?: React.CSSProperties;
  loop?: boolean;
  finalFrame?: boolean;
  onReady?: (element: HTMLDivElement) => void;
  onComplete?: () => void;
  onLoop?: () => void;
  onUnavailable?: () => void;
  pixelRatioLimit?: number;
  revealAfterLoad?: boolean;
  retryDelay?: number;
  visibleArtwork?: boolean;
  pauseOnScroll?: boolean;
  queueMount?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animationRef = useRef<AnimationItem | null>(null);
  const visible = useAnimationVisibility(containerRef, true, pauseOnScroll ? "onscreen-idle" : visibleArtwork ? "onscreen" : "nearby");

  const callbacks = useRef({ onReady, onComplete, onLoop, onUnavailable });
  useLayoutEffect(() => {
    callbacks.current = { onReady, onComplete, onLoop, onUnavailable };
  }, [onReady, onComplete, onLoop, onUnavailable]);

  useEffect(() => () => {
    animationRef.current?.destroy();
    animationRef.current = null;
    if (revealAfterLoad) containerRef.current?.removeAttribute("data-ready");
  }, [src, renderer, loop, finalFrame, pixelRatioLimit, revealAfterLoad]);

  useEffect(() => {
    if (animationRef.current) {
      if (visible && playing && !finalFrame) animationRef.current.play();
      else animationRef.current.pause();
      return;
    }
    // Keep an initialized renderer paused instead of rebuilding it after every scroll.
    if (!visible || (deferUntilPlaying && !playing)) return;
    let cancelled = false, retried = false, failureTimer: ReturnType<typeof setTimeout> | undefined;
    let cancelMount: (() => void) | undefined;
    function failed() {
      if (cancelled || failureTimer) return;
      if (revealAfterLoad) containerRef.current?.removeAttribute("data-ready");
      animationRef.current?.destroy();
      animationRef.current = null;
      if (!retried && retryDelay) {
        retried = true;
        failureTimer = setTimeout(() => { failureTimer = undefined; load(); }, retryDelay);
      } else callbacks.current.onUnavailable?.();
    }
    function load() {
      void Promise.all([ensureLottieScript(), fetchStickerAnimationData(src)]).then(([lottie, animationData]) => {
        if (cancelled || !containerRef.current) return;
        const mount = () => {
          if (cancelled || !containerRef.current || (visibleArtwork && document.hidden)) return;
          try {
            const item = lottie.loadAnimation({
              container: containerRef.current, renderer, loop, autoplay: playing && !finalFrame, animationData,
              ...(renderer === "canvas" ? { rendererSettings: { dpr: Math.min(window.devicePixelRatio || 1, pixelRatioLimit) } } : {}),
            });
            animationRef.current = item;
            // Do not interpolate vector shapes at a screen refresh rate above the authored frame rate.
            item.setSubframe(false);
            function ready() {
              if (animationRef.current !== item) return;
              if (finalFrame && item.totalFrames > 0) item.goToAndStop(item.totalFrames - 1, true);
              if (containerRef.current) callbacks.current.onReady?.(containerRef.current);
            }
            if ((revealAfterLoad || finalFrame) && !item.isLoaded) item.addEventListener("DOMLoaded", ready);
            else ready();
            item.addEventListener("loopComplete", () => callbacks.current.onLoop?.());
            item.addEventListener("complete", () => callbacks.current.onComplete?.());
            if (revealAfterLoad) {
              // Fire later: Lottie is still iterating its listeners during error dispatch.
              const renderFailed = () => queueMicrotask(() => { if (animationRef.current === item) failed(); });
              item.addEventListener("data_failed", renderFailed);
              item.addEventListener("error", renderFailed);
            }
          } catch { failed(); /* The poster remains available. */ }
        };
        // Every visible gift starts when its shared asset promise resolves. Keep
        // scrolling grid tiles queued within the 4ms frame budget.
        if (visibleArtwork && !queueMount) mount();
        else cancelMount = scheduleAnimationMount(mount);
      }).catch(failed);
    }
    load();
    return () => { cancelled = true; cancelMount?.(); clearTimeout(failureTimer); };
  }, [src, visible, renderer, playing, deferUntilPlaying, loop, finalFrame, pixelRatioLimit, revealAfterLoad, retryDelay, visibleArtwork, queueMount]);

  return <div ref={containerRef} className={className} style={style} />;
});
