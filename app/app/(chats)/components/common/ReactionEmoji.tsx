"use client";

import { memo, useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useReducedMotion } from "framer-motion";
import { canonicalReaction } from "@/lib/reaction-policy";
import { reactions } from "@/lib/telemoji-reactions";
import { telemojiName } from "@/lib/telemoji";
import { EmojiGlyph } from "./EmojiGlyph";
import { LottieSticker } from "./LottieSticker";

export const ReactionEmoji = memo(function ReactionEmoji({ emoji, pulseVersion, isPulsing }: {
  emoji: string; pulseVersion: number; isPulsing: boolean;
}) {
  const reduced = useReducedMotion();
  const canonical = canonicalReaction(emoji);
  const name = telemojiName(emoji);
  if (!canonical || !name) return <EmojiGlyph emoji={emoji} size={24} />;
  const still = <img alt={emoji} draggable={false} src={`/telemoji/${name}.webp`} className="size-6 shrink-0 object-contain" />;
  return isPulsing && !reduced
    ? <Playback key={pulseVersion} name={name} effect={reactions[canonical][0]}>{still}</Playback>
    : still;
});

// Emit from a single point behind the 24px emoji, including on tracks whose
// first visible TGS frame already has particles spread across the canvas.
const sparks = Array.from({ length: 10 }, (_, i) => {
  const angle = (i * 36 + 9) * Math.PI / 180;
  const radius = 29 + (i * 7) % 16;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, turn: i % 2 ? 210 : -160 };
});

function launchBurst(element: HTMLDivElement) {
  element.animate([
    { transform: "scale(0.025)" },
    { transform: "scale(0.14)", offset: 0.18 },
    { transform: "scale(0.76)", offset: 0.56 },
    { transform: "scale(1)" },
  ], { duration: 540, easing: "linear" });
  element.parentElement?.querySelectorAll<HTMLElement>("[data-reaction-spark]").forEach((spark, i) => {
    const { x, y, turn } = sparks[i];
    spark.animate([
      { transform: "translate(0,0) rotate(0) scale(.5)", opacity: 1 },
      { transform: `translate(${x * .64}px,${y * .64 - 4}px) rotate(${turn * .5}deg) scale(1)`, opacity: 1, offset: .45 },
      { transform: `translate(${x}px,${y + 5}px) rotate(${turn}deg) scale(.35)`, opacity: 0 },
    ], { duration: 430 + i % 3 * 55, delay: i % 3 * 16, easing: "cubic-bezier(.15,.55,.3,1)" });
  });
}

// Keep the surrounding animation outside clipped bubbles and media masks.
function Playback({ name, effect, children }: { name: string; effect: number; children: React.ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const burst = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState(false);
  const finish = useCallback(() => setDone(true), []);
  const [ready, setReady] = useState(false);
  const hideStill = useCallback(() => setReady(true), []);
  useLayoutEffect(() => {
    if (done) return;
    // The menu keeps an inert copy of the message during its exit.
    if (anchor.current?.closest("[data-message-helper-preview]")) {
      burst.current?.setAttribute("hidden", "");
      return;
    }
    let frame = 0;
    let lastTransform = "";
    const position = () => {
      if (!anchor.current || !burst.current) return;
      const rect = anchor.current.getBoundingClientRect();
      const transform = `translate3d(${rect.left + rect.width / 2}px,${rect.top + rect.height / 2}px,0) translate(-50%,-50%)`;
      if (lastTransform !== transform) {
        lastTransform = transform;
        burst.current.style.transform = transform;
      }
      frame = requestAnimationFrame(position);
    };
    position();
    return () => cancelAnimationFrame(frame);
  }, [done]);
  if (done) return children;
  return <span ref={anchor} className="pointer-events-none relative inline-flex size-6 shrink-0">
    <span style={{opacity: ready ? 0 : 1}}>{children}</span>
    <LottieSticker src={`/telemoji/${name}.tgs`} className="absolute inset-0 size-full" renderer="canvas" loop={false} onReady={hideStill} />
    {createPortal(<div ref={burst} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[200] size-36"
      style={{ maskImage: "radial-gradient(circle, transparent 9px, black 12px)" }}>
      <LottieSticker src={`/telemoji/effect-${effect}.tgs`} className="size-full" renderer="canvas" loop={false} onReady={launchBurst} onComplete={finish} />
      {sparks.map((_, i) => <span key={i} data-reaction-spark aria-hidden style={{
        position: "absolute", left: "50%", top: "50%", translate: "-50% -50%", opacity: 0,
        width: 5, height: i % 2 ? 9 : 5, borderRadius: i % 2 ? 2 : "50%",
        background: ["#ffd867", "#ff8277", "#84dcff", "#d4a9ff", "#ffedab"][i % 5],
      }} />)}
    </div>, document.body)}
  </span>;
}
