"use client";
import { gameAnimation, telemojiName } from "@/lib/telemoji";
import { memo, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { useEmojiEntry, openImportedPack } from "@/lib/client/pack-items";
import { PackMedia } from "./PackMedia";
import { getTelegramEmojiGifUrl } from "@/lib/client/telegram-emoji-gifs";
import assets from "@/lib/client/inline-emoji-assets.json";
import { useAnimationVisibility } from "@/lib/client/use-animation-visibility";
import { LottieSticker } from "@/app/app/(chats)/components/common/LottieSticker";

export const InlineEmoji = memo(function InlineEmoji({ emoji, id, size, className, messageId, gamePreviewSeed, previewOnly, vector = false }: { emoji?: string; id?: string; size?: number; className?: string; messageId?: string; gamePreviewSeed?: string; previewOnly?: boolean; vector?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const entry = useEmojiEntry(id);
  const name = emoji && !id ? telemojiName(emoji) : undefined;
  const draw = messageId ?? (name && gamePreviewSeed ? gamePreviewSeed + name : undefined);
  const game = emoji && draw ? gameAnimation(emoji, draw) : undefined;
  const filename = emoji ? getTelegramEmojiGifUrl(emoji)?.split("/").pop() : null;
  const asset = filename ? (assets as Record<string, {preview:string;still:string;large?:string;largeStill?:string}>)[filename] : null;
  const visible = useAnimationVisibility(ref, Boolean(entry || asset) && !reduced && !name && !game);
  const animate = Boolean(entry || asset) && visible && !reduced;
  const large = (size ?? 0) > 48;
  const src = animate && !(entry && !entry.packId && large) ? entry?.preview ?? (large ? asset?.large ?? asset?.preview : asset?.preview) : entry?.thumbnail ?? (large ? asset?.largeStill ?? asset?.still : asset?.still);
  const [failed, setFailed] = useState<string | null>(null);
  const label = entry?.emoji ?? emoji ?? "❔";
  if (name || game) return <span data-inline-emoji={emoji} role="img" aria-label={label}
    className={`${className ?? "inline-block shrink-0 mx-[0.025em]"} relative [&:has(canvas)>img]:opacity-0`}
    style={{width: size ?? "1.15em", height: size ?? "1.15em", verticalAlign: "-0.15em", lineHeight: 0}}>
    {name && <img alt="" loading="lazy" decoding="async" draggable={false} src={`/telemoji/${name}.webp`} className="block size-full object-contain" />}
    {(game || !previewOnly) && (game || !reduced) && <LottieSticker src={`/telemoji/${game ?? name}.tgs`} renderer="canvas"
      className="absolute inset-0 size-full" loop={!game || Boolean(gamePreviewSeed && !reduced)} finalFrame={Boolean(game && reduced)} />}
  </span>;
  return <span ref={ref} data-inline-emoji={id ?? emoji} data-emoji-adaptive={entry?.adaptive || undefined} data-emoji-playing={animate || undefined} role="img" aria-label={label}
    className={`${className ?? "inline-block shrink-0 align-[-0.15em] mx-[0.025em]"} relative [&:has(svg)>img]:opacity-0`}
    onClick={entry?.packId ? event => { if (event.currentTarget.closest('[contenteditable="true"]')) return; event.stopPropagation(); openImportedPack({ packId: entry.packId }); } : undefined}
    style={{ width: size ?? "1.15em", height: size ?? "1.15em", verticalAlign: "-0.15em", lineHeight: 0 }}>
    {entry?.packId && entry.format ? <PackMedia item={{ id: entry.id, packId: entry.packId, src: entry.animation, thumbnail: entry.thumbnail, format: entry.format, emoji: entry.emoji, adaptive: entry.adaptive }} playing={animate} vector={vector} /> : src && failed !== src ? <img src={src} alt="" draggable={false} loading="lazy" decoding="async" onError={()=>setFailed(src)} className="block size-full object-contain" style={{filter:entry?.adaptive ? "var(--inline-emoji-filter, brightness(0) invert(1))" : undefined}} />
      : <span className="inline-block" style={{lineHeight:1.15,fontSize:size}}>{label}</span>}
    {entry && !entry.packId && large ? <LottieSticker src={entry.animation} playing={animate} deferUntilPlaying className="absolute inset-0 size-full [&_svg]:!size-full" style={{filter:entry.adaptive ? "var(--inline-emoji-filter, brightness(0) invert(1))" : undefined}} /> : null}
  </span>;
});
