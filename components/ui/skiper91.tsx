"use client";
import { translate as t } from "@/lib/i18n/translate";
import { useTranslation } from "@/components/LocaleProvider";
import { MediaLoadingPreview } from "@/components/MediaLoadingPreview";


import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Maximize, Minimize, Volume2, VolumeX } from "lucide-react";
import { FaPlay, FaPause } from "react-icons/fa";
import { PiRewindFill } from "react-icons/pi";
import {
  motion,
  useMotionValue,
  useMotionValueEvent,
  type MotionValue,
} from "framer-motion";
import { LiquidSlider, type LiquidSliderHandle } from "@/components/ui/liquid-slider";
import { MediaPinchZoom } from "@/components/ui/media-pinch-zoom";
import { cn } from "@/lib/utils";

/**
 * Standard Liquid Glass styling matching the message composer input field
 */
export const LIQUID_GLASS_STYLE: React.CSSProperties = {
  backgroundColor: "var(--app-panel-background, rgba(24, 24, 28, 0.92))",
  backgroundImage: "var(--app-panel-sheen, none)",
  borderColor: "var(--app-panel-border, rgba(255, 255, 255, 0.08))",
  boxShadow:
    "var(--app-panel-highlight, inset 0 1px 0 rgba(255, 255, 255, 0.08))",
  backdropFilter: "var(--app-panel-filter, blur(8px) saturate(1.05))",
  WebkitBackdropFilter: "var(--app-panel-filter, blur(8px) saturate(1.05))",
};

/**
 * Format seconds into mm:ss or hh:mm:ss
 */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, "0")}:${secs
      .toString()
      .padStart(2, "0")}`;
  }
  return `${minutes.toString().padStart(2, "0")}:${secs
    .toString()
    .padStart(2, "0")}`;
}

/**
 * High-performance direct-DOM text component for single time readout (e.g. 0:20 or 0:31).
 * Updates DOM directly on integer-second changes with zero React re-renders.
 */
export const SingleTimeDisplay = memo(function SingleTimeDisplay({
  time,
  className,
  style,
}: {
  time: MotionValue<number>;
  className?: string;
  style?: React.CSSProperties;
}) {
  const t = useTranslation();
  const spanRef = useRef<HTMLSpanElement>(null);
  const lastSecRef = useRef<number>(-1);

  const update = useCallback(() => {
    if (!spanRef.current) return;
    const val = time.get() || 0;
    const sec = Math.floor(val);
    if (sec !== lastSecRef.current) {
      lastSecRef.current = sec;
      spanRef.current.textContent = formatTime(val);
    }
  }, [time]);

  useMotionValueEvent(time, "change", update);

  useEffect(() => {
    update();
  }, [update]);

  return (
    <span
      ref={spanRef}
      style={style}
      className={cn(
        "text-xs sm:text-[13px] font-mono tabular-nums text-white/90 select-none shrink-0 tracking-tight",
        className
      )}
    >
      00:00
    </span>
  );
});

/**
 * Ultra-performant direct-DOM text component for time readout.
 * Updates DOM directly on integer-second changes with 0 React re-renders.
 */
export const VideoTimeDisplay = memo(function VideoTimeDisplay({
  currentTime,
  duration,
  className,
  style,
}: {
  currentTime: MotionValue<number>;
  duration: MotionValue<number>;
  className?: string;
  style?: React.CSSProperties;
}) {
  const t = useTranslation();
  const spanRef = useRef<HTMLSpanElement>(null);
  const lastTextRef = useRef<string>("");

  const updateText = useCallback(() => {
    if (!spanRef.current) return;
    const curr = currentTime.get();
    const dur = duration.get();
    const text = `${formatTime(curr)} / ${formatTime(dur)}`;
    if (text !== lastTextRef.current) {
      lastTextRef.current = text;
      spanRef.current.textContent = text;
    }
  }, [currentTime, duration]);

  useMotionValueEvent(currentTime, "change", updateText);
  useMotionValueEvent(duration, "change", () => {
    lastTextRef.current = "";
    updateText();
  });

  useEffect(() => {
    updateText();
  }, [updateText]);

  return (
    <span
      ref={spanRef}
      style={style}
      className={cn(
        "h-10 md:h-11 flex items-center text-xs sm:text-[13px] font-mono tabular-nums text-white/80 select-none shrink-0 tracking-tight",
        className
      )}
    >
      00:00 / 00:00
    </span>
  );
});


export interface SkiperScrubberProps {
  currentTime: MotionValue<number>;
  duration: MotionValue<number>;
  onChange: (time: number) => void;
  onScrubStart: () => void;
  onScrubEnd: () => void;
  accentColor?: string;
  className?: string;
  showTimeLabels?: boolean;
}

/**
 * Lightweight iPhone-style Liquid Glass scrubber replacing the old Framer Motion scrubber.
 * Direct DOM updates via LiquidSliderHandle (zero React re-renders during playback or drag).
 */
export const SkiperScrubber = memo(function SkiperScrubber({
  currentTime,
  duration,
  onChange,
  onScrubStart,
  onScrubEnd,
  accentColor = "var(--ui-accent-solid, #8052d9)",
  className,
}: SkiperScrubberProps) {
  const t = useTranslation();
  const sliderRef = useRef<LiquidSliderHandle>(null);
  const badgeWrapRef = useRef<HTMLDivElement>(null);
  const badgeTextRef = useRef<HTMLSpanElement>(null);
  const lastSecRef = useRef(-1);

  const sync = useCallback(() => {
    sliderRef.current?.setValue(currentTime.get() || 0, Math.max(0, duration.get() || 0));
  }, [currentTime, duration]);

  useEffect(() => { sync(); }, [sync]);
  useMotionValueEvent(currentTime, "change", sync);
  useMotionValueEvent(duration, "change", sync);

  const handleHover = useCallback((info: { active: boolean; x: number; ratio: number }) => {
    const wrap = badgeWrapRef.current;
    const text = badgeTextRef.current;
    if (!wrap || !text) return;
    if (!info.active) {
      wrap.style.opacity = "0";
      return;
    }
    const dur = duration.get() || 0;
    const time = info.ratio * dur;
    const sec = Math.floor(time);
    if (sec !== lastSecRef.current) {
      lastSecRef.current = sec;
      text.textContent = formatTime(time);
    }
    wrap.style.transform = `translate3d(${info.x.toFixed(1)}px, 0, 0)`;
    wrap.style.opacity = "1";
  }, [duration]);

  return (
    <div className={cn("relative w-full select-none", className)}>
      <div
        ref={badgeWrapRef}
        aria-hidden="true"
        className="pointer-events-none absolute -top-8 left-0 -translate-x-1/2 opacity-0 transition-opacity duration-100 will-change-transform"
      >
        <span
          ref={badgeTextRef}
          data-liquid-glass
          style={{ ...LIQUID_GLASS_STYLE, color: accentColor }}
          className="inline-block rounded-md border px-2 py-1 text-[11px] font-mono leading-none whitespace-nowrap"
        >
          00:00
        </span>
      </div>
      <LiquidSlider
        ref={sliderRef}
        min={0}
        max={Math.max(1, duration.get() || 0)}
        step={1}
        value={currentTime.get() || 0}
        accentColor={accentColor}
        ariaLabel={t("Прогресс")}
        onScrubStart={onScrubStart}
        onChange={onChange}
        onScrubEnd={() => onScrubEnd()}
        onHover={handleHover}
      />
    </div>
  );
});

export interface CenterVideoControlsOverlayProps {
  isPlaying: boolean;
  onTogglePlay: () => void;
  onToggleControls: () => void;
  onSeek: (seconds: number) => void;
  accentColor?: string;
  isVisible?: boolean;
}

/**
 * Center On-Screen Video Controls (Telegram iOS style):
 * Tapping empty video area toggles/shows the interface instead of pausing.
 * Clicking directly on the Play/Pause button toggles playback even when UI is hidden.
 */
export const CenterVideoControlsOverlay = memo(function CenterVideoControlsOverlay({
  isPlaying,
  onTogglePlay,
  onSeek,
  isVisible = true,
}: CenterVideoControlsOverlayProps) {
  const t = useTranslation();
  return (
    <div
      className={cn(
        "absolute inset-0 flex items-center justify-center transition-[background-color] duration-200 ease-out select-none z-20 pointer-events-none",
        isVisible ? "bg-black/20" : "bg-transparent"
      )}
      aria-label={t("Управление видео")}
    >
      <div
        className={cn(
          "flex items-center justify-center gap-6 sm:gap-7 md:gap-5 transition-transform duration-200 ease-out pointer-events-none",
          isVisible ? "scale-100" : "scale-95"
        )}
      >
        {/* Rewind 15s Button */}
        <button
          type="button"
          inert={!isVisible}
          onClick={() => onSeek(-15)}
          data-liquid-glass style={LIQUID_GLASS_STYLE}
          className={cn(
            "group relative flex size-13 sm:size-14 md:size-11 aspect-square shrink-0 items-center justify-center rounded-full border text-white transition-[opacity,transform,border-color] duration-200 hover:border-white/20 hover:scale-108 active:scale-90 cursor-pointer shadow-xl select-none",
            isVisible ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          )}
          title={t("Назад на 15 секунд")}
          aria-label={t("Назад на 15 секунд")}
        >
          <PiRewindFill aria-hidden className="size-6 sm:size-7 md:size-5 text-white/90 group-hover:text-white transition-colors" />
        </button>

        {/* Center Play / Pause Button — stays clickable even while controls are hidden */}
        <button
          type="button"
          onClick={onTogglePlay}
          data-liquid-glass style={LIQUID_GLASS_STYLE}
          className={cn(
            "relative flex size-16 sm:size-18 md:size-14 aspect-square shrink-0 items-center justify-center rounded-full border text-white transition-[opacity,transform,border-color] duration-200 hover:border-white/25 hover:scale-108 active:scale-92 cursor-pointer shadow-2xl select-none pointer-events-auto",
            isVisible ? "opacity-100" : "opacity-0"
          )}
          aria-label={isPlaying ? t("Пауза") : t("Воспроизведение")}
        >
          <motion.span
            key="pause"
            animate={{ scale: isPlaying ? 1 : 0, opacity: isPlaying ? 1 : 0 }}
            transition={{ type: "spring", duration: 0.45, bounce: 0.3 }}
            style={{ transformOrigin: "center" }}
            className="absolute flex size-8 md:size-6 items-center justify-center"
          >
            <FaPause className="size-full fill-current text-inherit stroke-0" />
          </motion.span>
          <motion.span
            key="play"
            animate={{ scale: isPlaying ? 0 : 1, opacity: isPlaying ? 0 : 1 }}
            transition={{ type: "spring", duration: 0.45, bounce: 0.3 }}
            style={{ transformOrigin: "center" }}
            className="absolute flex size-8 md:size-6 items-center justify-center ml-1 md:ml-0.5"
          >
            <FaPlay className="size-full fill-current text-inherit stroke-0" />
          </motion.span>
        </button>

        {/* Forward 15s Button */}
        <button
          type="button"
          inert={!isVisible}
          onClick={() => onSeek(15)}
          data-liquid-glass style={LIQUID_GLASS_STYLE}
          className={cn(
            "group relative flex size-13 sm:size-14 md:size-11 aspect-square shrink-0 items-center justify-center rounded-full border text-white transition-[opacity,transform,border-color] duration-200 hover:border-white/20 hover:scale-108 active:scale-90 cursor-pointer shadow-xl select-none",
            isVisible ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          )}
          title={t("Вперёд на 15 секунд")}
          aria-label={t("Вперёд на 15 секунд")}
        >
          <PiRewindFill aria-hidden className="size-6 -scale-x-100 sm:size-7 md:size-5 text-white/90 group-hover:text-white transition-colors" />
        </button>
      </div>
    </div>
  );
});

/**
 * Backwards compatibility alias for CenterPlayPauseOverlay
 */
export const CenterPlayPauseOverlay = memo(function CenterPlayPauseOverlay({
  isPlaying,
  onToggle,
  onSeek,
  accentColor,
  isVisible = true,
}: {
  isPlaying: boolean;
  onToggle: () => void;
  onSeek?: (seconds: number) => void;
  accentColor?: string;
  isVisible?: boolean;
}) {
  return (
    <CenterVideoControlsOverlay
      isPlaying={isPlaying}
      onTogglePlay={onToggle}
      onToggleControls={onToggle}
      onSeek={onSeek || (() => {})}
      accentColor={accentColor}
      isVisible={isVisible}
    />
  );
});

export interface Skiper91Props {
  src?: string;
  poster?: string;
  autoPlay?: boolean;
  muted?: boolean;
  loop?: boolean;
  playsInline?: boolean;
  className?: string;
  videoClassName?: string;
  videoStyle?: React.CSSProperties;
  accentColor?: string;
  showControls?: boolean;
  onPlay?: () => void;
  onPause?: () => void;
  onEnded?: () => void;
  onError?: () => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onControlsVisibleChange?: (visible: boolean) => void;
  menuOpen?: boolean;
  extraControls?: React.ReactNode;
}

export interface Skiper91Handle {
  play: () => Promise<void>;
  pause: () => void;
  togglePlay: () => Promise<void>;
  seek: (seconds: number) => void;
  toggleMute: () => void;
  requestFullscreen: () => void;
  getVideoElement: () => HTMLVideoElement | null;
}

/**
 * Skiper91 Video Player
 * High-performance, spacious video player with smooth elastic rubber-band scrubbing,
 * liquid glass center overlay controls (Rewind, Play/Pause, Forward),
 * Auto-hide on inactivity and click to pause.
 */
export const Skiper91 = forwardRef<HTMLVideoElement, Skiper91Props>(
  (
    {
      src = "/video/random/iphone.mp4",
      poster,
      autoPlay = true,
      muted: defaultMuted = false,
      loop = false,
      playsInline = true,
      className,
      videoClassName,
      videoStyle,
      accentColor = "var(--ui-accent-solid, #8052d9)",
      showControls = true,
      onPlay,
      onPause,
      onEnded,
      onError,
      onTimeUpdate,
      onControlsVisibleChange,
      menuOpen = false,
      extraControls,
    },
    forwardedRef
  ) => {
  const t = useTranslation();
    const innerVideoRef = useRef<HTMLVideoElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);

    useImperativeHandle(forwardedRef, () => innerVideoRef.current as HTMLVideoElement);

    const currentTimeMotion = useMotionValue(0);
    const durationMotion = useMotionValue(0);

    const isScrubbingRef = useRef(false);
    const wasPlayingBeforeScrubRef = useRef(false);

    // States that only change on user interaction (not on every frame!)
    const [isPlaying, setIsPlaying] = useState(false);
    const [isMuted, setIsMuted] = useState(defaultMuted);
    const menuOpenRef = useRef(menuOpen);
    menuOpenRef.current = menuOpen;
    const [playbackRate, setPlaybackRate] = useState(1);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [hasError, setHasError] = useState(false);
    const [readySrc, setReadySrc] = useState<string | null>(null);

    const [controlsVisible, setControlsVisible] = useState(true);
    const hoveringControlsRef = useRef(false);
    const hideControlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const clearControlsTimer = useCallback(() => {
      if (hideControlsTimerRef.current !== null) clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }, []);
    const showControlsTemporarily = useCallback(() => {
      setControlsVisible(true);
      clearControlsTimer();
      if (hoveringControlsRef.current || isScrubbingRef.current || menuOpenRef.current) return;
      hideControlsTimerRef.current = setTimeout(() => {
        hideControlsTimerRef.current = null;
        if (!isScrubbingRef.current && !menuOpenRef.current && !hoveringControlsRef.current) {
          setControlsVisible(false);
        }
      }, 2200);
    }, [clearControlsTimer]);

    useEffect(() => {
      onControlsVisibleChange?.(controlsVisible);
    }, [controlsVisible, onControlsVisibleChange]);

    useEffect(() => {
      if (menuOpen) {
        clearControlsTimer();
        setControlsVisible(true);
      } else {
        showControlsTemporarily();
      }
    }, [menuOpen, clearControlsTimer, showControlsTemporarily]);

    const toggleControls = useCallback(() => {
      if (controlsVisible && !menuOpenRef.current) {
        clearControlsTimer();
        setControlsVisible(false);
      } else {
        showControlsTemporarily();
      }
    }, [controlsVisible, clearControlsTimer, showControlsTemporarily]);

    useEffect(() => {
      showControlsTemporarily();
      return clearControlsTimer;
    }, [clearControlsTimer, showControlsTemporarily, src]);

    // Track mouse across the whole media viewer (including MediaViewerTopBar outside Skiper91)
    // so moving up to the "..." menu or hovering controls never dismisses the interface.
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;
      const scope = (container.closest("[data-media-viewer]") as HTMLElement | null) ?? container;
      const isControlTarget = (target: EventTarget | null) =>
        target instanceof Element && Boolean(target.closest("[data-media-viewer-controls], [data-profile-action-menu]"));

      const onPointerMove = (event: PointerEvent) => {
        if (event.pointerType !== "mouse") return;
        hoveringControlsRef.current = isControlTarget(event.target);
        if (hoveringControlsRef.current) {
          clearControlsTimer();
          setControlsVisible(true);
        } else {
          showControlsTemporarily();
        }
      };

      const onPointerLeave = (event: PointerEvent) => {
        if (event.pointerType !== "mouse") return;
        hoveringControlsRef.current = false;
        if (isScrubbingRef.current || menuOpenRef.current) return;
        clearControlsTimer();
        setControlsVisible(false);
      };

      scope.addEventListener("pointermove", onPointerMove);
      scope.addEventListener("pointerleave", onPointerLeave);
      return () => {
        hoveringControlsRef.current = false;
        scope.removeEventListener("pointermove", onPointerMove);
        scope.removeEventListener("pointerleave", onPointerLeave);
      };
    }, [clearControlsTimer, showControlsTemporarily]);

    // Frame synchronization purely via MotionValues (Zero React re-renders!)
    useEffect(() => {
      const video = innerVideoRef.current;
      if (!video) return;

      const handleLoadedMetadata = () => {
        const dur = video.duration || 0;
        durationMotion.set(dur);
        currentTimeMotion.set(video.currentTime || 0);
        setHasError(false);
      };

      const handleEnded = () => {
        currentTimeMotion.set(video.duration || 0);
        setIsPlaying(false);
        clearControlsTimer();
        setControlsVisible(true);
        onEnded?.();
      };

      let rafId: number | null = null;
      let lastTime = -1;
      const step = () => {
        if (!isScrubbingRef.current && !video.paused) {
          const curr = video.currentTime;
          if (Math.abs(curr - lastTime) > 0.015) {
            lastTime = curr;
            currentTimeMotion.set(curr);
            onTimeUpdate?.(curr, video.duration || 0);
          }
        }
        rafId = requestAnimationFrame(step);
      };

      const handlePlay = () => {
        setIsPlaying(true);
        showControlsTemporarily();
        if (rafId === null) {
          rafId = requestAnimationFrame(step);
        }
        onPlay?.();
      };

      const handlePause = () => {
        setIsPlaying(false);
        showControlsTemporarily();
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (!isScrubbingRef.current) {
          currentTimeMotion.set(video.currentTime);
        }
        onPause?.();
      };

      const handleError = () => {
        setHasError(true);
        setIsPlaying(false);
        clearControlsTimer();
        setControlsVisible(true);
        onError?.();
      };

      video.addEventListener("loadedmetadata", handleLoadedMetadata);
      video.addEventListener("ended", handleEnded);
      video.addEventListener("play", handlePlay);
      video.addEventListener("pause", handlePause);
      video.addEventListener("error", handleError);

      if (video.readyState >= 1) {
        handleLoadedMetadata();
      }
      if (!video.paused) {
        setIsPlaying(true);
        rafId = requestAnimationFrame(step);
      }

      return () => {
        video.removeEventListener("loadedmetadata", handleLoadedMetadata);
        video.removeEventListener("ended", handleEnded);
        video.removeEventListener("play", handlePlay);
        video.removeEventListener("pause", handlePause);
        video.removeEventListener("error", handleError);
        if (rafId !== null) cancelAnimationFrame(rafId);
      };
    }, [
      currentTimeMotion,
      durationMotion,
      onEnded,
      onError,
      onPause,
      onPlay,
      onTimeUpdate,
      clearControlsTimer,
      showControlsTemporarily,
    ]);

    // Fullscreen listener
    useEffect(() => {
      const handleFullscreenChange = () => {
        setIsFullscreen(!!document.fullscreenElement);
      };
      document.addEventListener("fullscreenchange", handleFullscreenChange);
      return () => {
        document.removeEventListener("fullscreenchange", handleFullscreenChange);
      };
    }, []);

    const playVideo = useCallback(async () => {
      const video = innerVideoRef.current;
      if (!video) return;
      if (video.currentTime >= video.duration) {
        video.currentTime = 0;
      }
      try {
        await video.play();
        setIsPlaying(true);
      } catch (err) {
        console.warn("Failed to play video:", err);
      }
    }, []);

    const pauseVideo = useCallback(() => {
      const video = innerVideoRef.current;
      if (!video) return;
      video.pause();
      setIsPlaying(false);
    }, []);

    const togglePlay = useCallback(() => {
      const video = innerVideoRef.current;
      if (!video) return;
      if (video.paused) {
        void playVideo();
      } else {
        pauseVideo();
      }
      showControlsTemporarily();
    }, [pauseVideo, playVideo, showControlsTemporarily]);

    const toggleMute = useCallback(() => {
      const video = innerVideoRef.current;
      if (!video) return;
      const nextMuted = !video.muted;
      video.muted = nextMuted;
      setIsMuted(nextMuted);
      showControlsTemporarily();
    }, [showControlsTemporarily]);

    const seekSeconds = useCallback(
      (delta: number) => {
        const video = innerVideoRef.current;
        if (!video) return;
        const dur = video.duration || 0;
        const nextTime = Math.max(0, Math.min(dur, video.currentTime + delta));
        video.currentTime = nextTime;
        currentTimeMotion.set(nextTime);
        showControlsTemporarily();
      },
      [currentTimeMotion, showControlsTemporarily]
    );

    const cyclePlaybackRate = useCallback(() => {
      const video = innerVideoRef.current;
      if (!video) return;
      const rates = [1, 1.25, 1.5, 2, 0.5];
      const currentIndex = rates.indexOf(playbackRate);
      const nextRate = rates[(currentIndex + 1) % rates.length];
      video.playbackRate = nextRate;
      setPlaybackRate(nextRate);
      showControlsTemporarily();
    }, [playbackRate, showControlsTemporarily]);

    const toggleFullscreen = useCallback(() => {
      const target = containerRef.current || innerVideoRef.current;
      if (!target) return;
      if (!document.fullscreenElement) {
        void target.requestFullscreen().catch(() => undefined);
      } else {
        void document.exitFullscreen().catch(() => undefined);
      }
    }, []);

    // Keyboard navigation
    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (
          e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.closest("input,textarea,select,button,[role='slider']"))
        ) {
          return;
        }
        if (e.code === "Space" || e.code === "KeyK") {
          e.preventDefault();
          togglePlay();
        } else if (e.code === "ArrowLeft" || e.code === "KeyJ") {
          e.preventDefault();
          seekSeconds(-15);
        } else if (e.code === "ArrowRight" || e.code === "KeyL") {
          e.preventDefault();
          seekSeconds(15);
        } else if (e.code === "KeyM") {
          e.preventDefault();
          toggleMute();
        } else if (e.code === "KeyF") {
          e.preventDefault();
          toggleFullscreen();
        }
      };

      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }, [seekSeconds, toggleFullscreen, toggleMute, togglePlay]);

    return (
      <div
        ref={containerRef}
        className={cn(
          "relative flex h-full w-full items-center justify-center overflow-hidden select-none p-0 md:p-6",
          className
        )}
      >
        <div className="relative flex flex-col items-center justify-center w-full h-full md:w-auto md:h-auto max-w-full max-h-full">
          {/* 1. Video Card with Pinch-Zoom & Exact Dead-Center Controls */}
          <div
            className="relative flex items-center justify-center w-full h-full md:w-auto md:h-auto max-w-full max-h-full overflow-hidden shadow-2xl group cursor-pointer rounded-none md:rounded-3xl"
            onDoubleClick={toggleFullscreen}
          >
            {hasError ? (
              <div className="flex h-[320px] w-full max-w-md flex-col items-center justify-center gap-3 rounded-3xl bg-black/60 backdrop-blur-md text-sm text-zinc-300 p-6 text-center border border-white/10 shadow-2xl">
                <span className="font-medium">
                  {t("Видео недоступно или формат не поддерживается")}</span>
              </div>
            ) : (
              <>
                <MediaPinchZoom resetKey={src} onTap={toggleControls} className="w-full h-full md:w-auto md:h-auto">
                  <video
                    ref={innerVideoRef}
                    src={src || undefined}
                    autoPlay={autoPlay}
                    muted={defaultMuted}
                    loop={loop}
                    playsInline={playsInline}
                    preload="metadata"
                    onLoadedData={() => setReadySrc(src)}
                    onCanPlay={() => setReadySrc(src)}
                    style={videoStyle}
                    className={cn(
                      "w-full h-full max-h-[100dvh] max-w-[100vw] md:max-h-[calc(100dvh-190px)] md:max-w-[min(90vw,1200px)] object-contain transition-opacity rounded-none md:rounded-3xl shadow-2xl pointer-events-none",
                      videoClassName,
                      readySrc !== src && "opacity-0"
                    )}
                  />
                </MediaPinchZoom>
                {readySrc !== src && <MediaLoadingPreview preview={poster} fit="contain" />}

                {/* Liquid Glass Center On-Screen Controls */}
                <CenterVideoControlsOverlay
                  isPlaying={isPlaying}
                  onTogglePlay={togglePlay}
                  onToggleControls={toggleControls}
                  onSeek={seekSeconds}
                  accentColor={accentColor}
                  isVisible={controlsVisible}
                />
              </>
            )}
          </div>

          {/* 2. Skiper91 Floating Bottom Dock (Telegram iOS style) */}
          {showControls && !hasError ? (
            <div
              inert={!controlsVisible}
              onClick={(e) => e.stopPropagation()}
              className={cn(
                "fixed bottom-0 inset-x-0 z-30 pb-[max(env(safe-area-inset-bottom),14px)] pt-3 px-3 sm:px-4 pointer-events-auto",
                "md:fixed md:bottom-6 md:inset-x-0 md:z-30 md:pb-0 md:pt-0 md:px-0 md:w-full md:max-w-[min(100%,680px)] md:mx-auto",
                "flex flex-col items-center gap-2.5 transition-opacity duration-150",
                controlsVisible ? "opacity-100" : "opacity-0 pointer-events-none"
              )}
            >
              {/* 1. Telegram iOS Scrubber Capsule Pill: [ 0:20 ]  ======o======  [ 0:31 ] */}
              <div
                data-media-viewer-controls
                data-liquid-glass style={LIQUID_GLASS_STYLE}
                className="w-full max-w-[min(100%,640px)] rounded-full px-4 sm:px-5 py-1.5 sm:py-2 md:py-1 border shadow-xl flex items-center gap-3 select-none"
              >
                <SingleTimeDisplay time={currentTimeMotion} className="text-white/90 font-medium" />
                <SkiperScrubber
                  currentTime={currentTimeMotion}
                  duration={durationMotion}
                  accentColor={accentColor}
                  onScrubStart={() => {
                    const video = innerVideoRef.current;
                    if (!video) return;
                    isScrubbingRef.current = true;
                    wasPlayingBeforeScrubRef.current = !video.paused;
                    video.pause();
                    showControlsTemporarily();
                  }}
                  onChange={(newTime) => {
                    const video = innerVideoRef.current;
                    if (!video) return;
                    const dur = durationMotion.get() || 0;
                    const clamped = Math.min(Math.max(newTime, 0), dur);
                    video.currentTime = clamped;
                    currentTimeMotion.set(clamped);
                    showControlsTemporarily();
                  }}
                  onScrubEnd={() => {
                    isScrubbingRef.current = false;
                    if (wasPlayingBeforeScrubRef.current) {
                      void playVideo();
                    }
                    showControlsTemporarily();
                  }}
                  className="flex-1"
                />
                <SingleTimeDisplay time={durationMotion} className="text-white/60 font-medium" />
              </div>

              {/* 2. Centered Action Buttons Row: [ Volume ]  [ 1X ]  [ Fullscreen ] */}
              <div data-media-viewer-controls className="flex items-center justify-center gap-3 sm:gap-4 md:gap-2.5 text-white w-full">
                {/* Volume Mute / Unmute Button (no slider) */}
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-pressed={isMuted}
                  data-liquid-glass style={LIQUID_GLASS_STYLE}
                  className="flex size-10 md:size-9 shrink-0 items-center justify-center rounded-full border text-white/80 hover:text-white hover:border-white/20 active:scale-95 transition-all cursor-pointer select-none shadow-lg"
                  aria-label={isMuted ? t("Включить звук") : t("Выключить звук")}
                  title={isMuted ? t("Включить звук") : t("Выключить звук")}
                >
                  {isMuted ? (
                    <VolumeX className="size-5 md:size-4" />
                  ) : (
                    <Volume2 className="size-5 md:size-4" />
                  )}
                </button>

                {/* Speed Selector (0.5x, 1x, 1.25x, 1.5x, 2x) */}
                <button
                  type="button"
                  onClick={cyclePlaybackRate}
                  data-liquid-glass style={LIQUID_GLASS_STYLE}
                  className="flex h-10 md:h-9 px-4 md:px-3 items-center justify-center rounded-full border text-xs font-semibold text-white/90 hover:text-white hover:border-white/20 active:scale-95 transition-all cursor-pointer select-none tabular-nums shrink-0 shadow-lg"
                  title={t("Скорость воспроизведения")}
                  aria-label={t("Скорость {0}x", { 0: playbackRate })}
                >
                  {playbackRate}X
                </button>

                {/* Fullscreen Button */}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  data-liquid-glass style={LIQUID_GLASS_STYLE}
                  className="flex size-10 md:size-9 items-center justify-center rounded-full border text-white/80 hover:text-white hover:border-white/20 active:scale-95 transition-all cursor-pointer select-none shrink-0 shadow-lg"
                  title={isFullscreen ? t("Обычный экран") : t("Во весь экран")}
                  aria-label={isFullscreen ? t("Выйти из полноэкранного режима") : t("Во весь экран")}
                >
                  {isFullscreen ? (
                    <Minimize className="size-5 md:size-4" />
                  ) : (
                    <Maximize className="size-5 md:size-4" />
                  )}
                </button>

                {extraControls}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  }
);

Skiper91.displayName = "Skiper91";

export default Skiper91;
