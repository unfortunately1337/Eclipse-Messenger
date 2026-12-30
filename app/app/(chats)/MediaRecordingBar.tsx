"use client";
import { useVoiceRecordingAmplitude } from "@/lib/client/voice-waveform";
import { useTranslation } from "@/components/LocaleProvider";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, type RefObject, type MutableRefObject } from "react";

export function RecordingCancelButton({ onCancel }: { onCancel: () => void }) {
  const t = useTranslation();
  return <button type="button" aria-label={t("Отменить запись")}
    onPointerDown={event => { event.stopPropagation(); event.preventDefault(); }}
    onClick={event => { event.stopPropagation(); event.preventDefault(); onCancel(); }}
    className="pointer-events-auto cursor-pointer px-3 py-1 text-[13.5px] font-medium text-[color:var(--ui-accent-solid,#fff)] transition-[color,opacity,transform] hover:opacity-80 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current sm:text-[14px]">
    {t("Отмена")}</button>;
}

export function formatRecordingTimer(durationMs: number) {
  const safeDuration = Math.max(0, Math.floor(durationMs));
  const totalSeconds = Math.floor(safeDuration / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const centiseconds = Math.floor((safeDuration % 1000) / 10);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")},${String(centiseconds).padStart(2, "0")}`;
}

type MediaRecordingBarProps = {
  stream?: MediaStream | null;
  active?: boolean;
  captureSamplesRef?: MutableRefObject<number[]>;
  durationMs: number;
  onCancel: () => void;
};

export function MediaRecordingBar({ durationMs, onCancel, stream, active, captureSamplesRef }: MediaRecordingBarProps) {
  const legacyAmplitude = useVoiceRecordingAmplitude(stream ?? null, !!active, { captureSamplesRef });

  return (
    <div data-media-recording-bar className="relative isolate flex h-full w-full min-w-0 items-center justify-between overflow-hidden rounded-full px-3 select-none md:px-3.5">
      {active && <RecordingSendWave amplitude={legacyAmplitude} />}
      <div className="relative z-10 flex shrink-0 items-center">
        <span className="font-mono tabular-nums text-[13px] sm:text-[13.5px] font-semibold tracking-tight text-white/95">
          {formatRecordingTimer(durationMs)}
        </span>
      </div>

      {/* Center: Cancel text button positioned in the exact middle */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 hidden items-center justify-center pointer-events-auto z-10 md:flex">
        <RecordingCancelButton onCancel={onCancel} />
      </div>

      {/* Right spacer */}
      <div className="shrink-0 w-8" />
    </div>
  );
}

/** One composited SVG around the recording send button; no React frame updates. */
export function RecordingSendWave({ amplitude }: { amplitude: RefObject<number> }) {
  const shape = useRef<SVGPathElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0, last = 0, level = 0;
    const draw = (now: number) => {
      if (now - last >= 32 && !document.hidden) {
        const elapsed = last ? Math.min(100, now - last) : 33;
        last = now;
        const target = Math.min(1, Math.max(0, amplitude.current ?? 0));
        level += (target - level) * (1 - Math.exp(-elapsed / (target > level ? 100 : 210)));
        const phase = now / 620;
        const points = Array.from({ length: 10 }, (_, index) => {
          const angle = index * Math.PI * 2 / 10;
          const radius = 26 + 16 * level + (1 + 6 * level) * Math.sin(angle * 3 + phase) + 2 * level * Math.cos(angle * 2 - phase);
          return [56 + Math.cos(angle) * radius, 56 + Math.sin(angle) * radius];
        });
        const middle = (a: number[], b: number[]) => ((a[0]+b[0])/2).toFixed(1) + " " + ((a[1]+b[1])/2).toFixed(1);
        let path = "M " + middle(points[9], points[0]);
        for (let i=0; i<points.length; i++) path += " Q " + points[i][0].toFixed(1) + " " + points[i][1].toFixed(1) + " " + middle(points[i], points[(i+1)%points.length]);
        shape.current?.setAttribute("d", path + " Z");
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [amplitude]);
  return <motion.svg aria-hidden viewBox="0 0 112 112"
    initial={reduced ? false : { scale: 0.48, opacity: 0 }}
    animate={{ scale: 1, opacity: 1 }}
    exit={reduced ? { opacity: 0 } : { scale: 0.5, opacity: 0, transition: { duration: 0.16, ease: [0.4, 0, 1, 1] } }}
    transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 220, damping: 24, mass: 0.9 }}
    className="pointer-events-none absolute bottom-1/2 left-1/2 z-0 size-[164px] md:size-[180px] -translate-x-1/2 translate-y-1/2 overflow-visible will-change-transform"
    style={{ color: "var(--ui-accent-solid,#8052d9)" }}>
    <path ref={shape} d="M56 30a26 26 0 1 1 0 52a26 26 0 1 1 0-52" fill="currentColor" fillOpacity=".42" />
  </motion.svg>;
}
