"use client";

import { useTranslation } from "@/components/LocaleProvider";
import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useMusicPlayback } from "@/lib/client/music-playback";
import { cn } from "@/lib/utils";
import { deriveMusicLabel } from "../../chat-message-transport";

const AUDIO_LINES = [
  { normal: "M6 6v11", peak: "M6 10v3", duration: 1.5 },
  { normal: "M10 3v18", peak: "M10 9v5", duration: 1 },
  { normal: "M14 8v7", peak: "M14 6v11", duration: 0.8 },
  { normal: "M18 5v13", peak: "M18 7v9", duration: 1.5 },
];

function ProfileMusicIcon({ playing }: { playing: boolean }) {
  return (
    <svg className="profile-music-glyph relative shrink-0" aria-hidden="true" width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 10v3" />
      {AUDIO_LINES.map(line => (
        <motion.path
          key={line.normal}
          d={line.normal}
          initial={{ d: line.normal }}
          animate={{ d: playing ? [line.normal, line.peak, line.normal] : line.normal }}
          transition={playing ? { duration: line.duration, repeat: Infinity, ease: "easeInOut" } : { duration: 0.2, repeat: 0 }}
        />
      ))}
      <path d="M22 10v3" />
    </svg>
  );
}

export function ProfileMusicCaption({
  url,
  title,
  author,
  coverUrl,
  className,
}: {
  url: string;
  title?: string | null;
  author?: string | null;
  coverUrl?: string | null;
  className?: string;
}) {
  const t = useTranslation();
  const safeUrl = url.trim();
  const safeTitle = (title ?? "").trim() || deriveMusicLabel(safeUrl);
  const safeAuthor = (author ?? "").trim();
  const fullLabel = safeAuthor ? `${safeAuthor} - ${safeTitle}` : safeTitle;
  const playback = useMusicPlayback(safeUrl);
  const reducedMotion = useReducedMotion();
  const progress = playback.durationMs > 0 && Number.isFinite(playback.durationMs) && Number.isFinite(playback.positionMs)
    ? Math.max(0, Math.min(100, playback.positionMs / playback.durationMs * 100)) : 0;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLSpanElement | null>(null);
  const [overflowPx, setOverflowPx] = useState(0);

  useEffect(() => {
    const checkOverflow = () => {
      if (containerRef.current && textRef.current) {
        const containerWidth = containerRef.current.clientWidth;
        const textWidth = textRef.current.scrollWidth;
        if (containerWidth > 0 && textWidth > containerWidth + 4) {
          setOverflowPx(textWidth - containerWidth + 14);
        } else {
          setOverflowPx(0);
        }
      }
    };

    checkOverflow();
    const timer = setTimeout(checkOverflow, 80);
    const observer = new ResizeObserver(checkOverflow);
    if (containerRef.current) {
      observer.observe(containerRef.current);
    }
    window.addEventListener("resize", checkOverflow);

    return () => {
      clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener("resize", checkOverflow);
    };
  }, [fullLabel]);

  if (!safeUrl) return null;

  return (
    <button
      type="button"
      onClick={() => {
        window.dispatchEvent(
          new CustomEvent("eclipse:music-play", {
            detail: {
              url: safeUrl,
              label: safeTitle,
              title: safeTitle,
              author: safeAuthor,
              coverUrl: (coverUrl ?? "").trim(),
              userInitiated: true,
            },
          }),
        );
      }}
      className={cn(
        "profile-music-caption",
        className,
      )}
      aria-label={playback.playing ? `${t("Пауза")}: ${fullLabel}` : t("Воспроизвести музыку: {0}", { 0: fullLabel })}
      aria-pressed={playback.playing}
      data-playing={playback.playing || undefined}
    >
      <span className="profile-music-progress" style={{ width: `${progress}%` }} aria-hidden="true" />
      <ProfileMusicIcon playing={playback.playing && !reducedMotion} />
      <div
        ref={containerRef}
        className="relative min-w-0 overflow-hidden text-[12px] leading-tight tracking-tight"
      >
        <span
          ref={textRef}
          style={
            overflowPx > 0 && !reducedMotion
              ? ({
                  "--overflow-shift": `-${overflowPx}px`,
                  animation: `profile-music-bounce ${Math.max(6, Math.min(18, overflowPx * 0.08 + 4))}s ease-in-out infinite alternate`,
                  animationDelay: "1.2s",
                } as React.CSSProperties)
              : undefined
          }
          className="inline-flex items-center gap-1.5 whitespace-nowrap will-change-transform"
        >
          <span>
            <strong className="font-semibold">{safeTitle}</strong>
            {safeAuthor ? <span className="opacity-70 font-normal"> — {safeAuthor}</span> : null}
          </span>
        </span>
      </div>
    </button>
  );
}
