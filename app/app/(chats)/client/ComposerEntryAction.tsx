"use client";

import { AnimatePresence, motion } from "framer-motion";
import { type CSSProperties, type MouseEvent, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const ease = [0.22, 1, 0.36, 1] as const;
const accent = "var(--ui-accent-solid,#8052d9)";

export function ComposerEntryButton({
  label, onClick, material, transparent, reducedMotion, accented = true, busy = false, disabled = false, bot = false,
}: {
  label: string;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  material: CSSProperties;
  transparent: boolean;
  reducedMotion: boolean | null;
  accented?: boolean;
  busy?: boolean;
  disabled?: boolean;
  bot?: boolean;
}) {
  return (
    <div className="flex justify-center">
      <button
        type="button"
        data-bot-start={bot || undefined}
        data-channel-entry={!bot || undefined}
        aria-label={label}
        aria-busy={busy}
        disabled={disabled}
        onClick={onClick}
        style={material}
        className="relative isolate grid h-10 w-[220px] max-w-[70%] place-items-center overflow-hidden rounded-full border px-5 text-[14px] font-medium text-zinc-100 transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98] disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent-solid,#8052d9)] cursor-pointer motion-reduce:transition-none"
      >
        <span aria-hidden="true" className={cn("pointer-events-none absolute inset-0 -z-10 rounded-full border border-white/20", !reducedMotion && "motion-safe:transition-opacity motion-safe:duration-[380ms]")}
          style={{
            opacity: accented ? 1 : 0,
            backgroundColor: transparent ? `color-mix(in srgb,${accent} 84%,transparent)` : accent,
            backgroundImage: transparent ? "linear-gradient(155deg,rgba(255,255,255,.2),transparent 65%)" : undefined,
            boxShadow: "inset 0 1px 0 rgba(255,255,255,.22)",
          }} />
        <AnimatePresence initial={false}>
          <motion.span
            key={label}
            aria-hidden="true"
            className="col-start-1 row-start-1 max-w-full truncate"
            style={{ color: accented ? "var(--ui-accent-contrast,#fff)" : undefined }}
            initial={{ opacity: 0, y: reducedMotion ? 0 : 6 }}
            animate={{ opacity: 1, y: 0, transition: { duration: reducedMotion ? 0 : 0.26, delay: reducedMotion ? 0 : 0.08, ease } }}
            exit={{ opacity: 0, y: reducedMotion ? 0 : -5, transition: { duration: reducedMotion ? 0 : 0.15, ease } }}
          >
            {label}
          </motion.span>
        </AnimatePresence>
      </button>
    </div>
  );
}

export function ChannelComposerAction({
  canSubscribe, subscribe, toggleSound, subscribeLabel, soundLabel, ...appearance
}: Pick<Parameters<typeof ComposerEntryButton>[0], "material" | "transparent" | "reducedMotion"> & {
  canSubscribe: boolean;
  subscribe: () => Promise<void>;
  toggleSound: () => void;
  subscribeLabel: string;
  soundLabel: string;
}) {
  const [pending, setPending] = useState(false);

  async function handleClick() {
    if (!canSubscribe) {
      toggleSound();
      return;
    }
    if (pending) return;
    setPending(true);
    try {
      await subscribe();
    } finally {
      setPending(false);
    }
  }

  return <ComposerEntryButton {...appearance} label={canSubscribe ? subscribeLabel : soundLabel}
    accented={canSubscribe} busy={canSubscribe && pending} disabled={canSubscribe && pending} onClick={() => void handleClick()} />;
}

export function useBotComposerReveal({
  footerRef, chat, inputVisible, reducedMotion, start,
}: {
  footerRef: RefObject<HTMLElement | null>;
  chat?: string | null;
  inputVisible: boolean;
  reducedMotion: boolean | null;
  start: () => Promise<boolean>;
}) {
  const source = useRef<{ chat: string; rect: DOMRect } | null>(null);

  useLayoutEffect(() => {
    const origin = source.current;
    if (!origin) return;
    if (origin.chat !== chat || reducedMotion) {
      source.current = null;
      return;
    }
    if (!inputVisible) return;
    source.current = null;
    const footer = footerRef.current;
    if (!footer) return;
    const surface = footer.querySelector<HTMLElement>("[data-message-composer-surface]");
    const wash = footer.querySelector<HTMLElement>("[data-bot-composer-wash]");
    if (!surface || !wash || !surface.offsetWidth || !surface.offsetHeight || typeof wash.animate !== "function") return;

    const target = surface.getBoundingClientRect();
    const from = origin.rect;
    const dx = from.left + from.width / 2 - target.left - target.width / 2;
    const dy = from.top + from.height / 2 - target.top - target.height / 2;
    Object.assign(wash.style, {
      left: `${surface.offsetLeft}px`, top: `${surface.offsetTop}px`,
      width: `${surface.offsetWidth}px`, height: `${surface.offsetHeight}px`,
    });

    const animations = [
      wash.animate([
        { transform: `translate3d(${dx}px,${dy}px,0) scale(${from.width / target.width},${from.height / target.height})`, opacity: 1 },
        { opacity: 0.75, offset: 0.46 },
        { transform: "translate3d(0,0,0) scale(1)", opacity: 0 },
      ], { duration: 460, easing: "cubic-bezier(.22,.78,.28,1)" }),
      surface.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 270, delay: 100, fill: "backwards", easing: "ease-out",
      }),
    ];
    for (const [selector, x, delay] of [["[data-bot-composer-attach]", 13, 105], ["[data-composer-send]", -13, 145]] as const) {
      const control = footer.querySelector<HTMLElement>(selector);
      if (control) animations.push(control.animate([
        { opacity: 0, translate: `${x}px 0`, scale: "0.78" },
        { opacity: 1, translate: "0 0", scale: "1" },
      ], { duration: 290, delay, fill: "backwards", easing: "cubic-bezier(.22,1,.36,1)" }));
    }
    return () => animations.forEach(animation => animation.cancel());
  }, [chat, footerRef, inputVisible, reducedMotion]);

  return async (event: MouseEvent<HTMLButtonElement>) => {
    const button = event.currentTarget;
    const origin = !reducedMotion && chat ? { chat, rect: button.getBoundingClientRect() } : null;
    source.current = origin;
    if (!await start() && source.current === origin) source.current = null;
  };
}
