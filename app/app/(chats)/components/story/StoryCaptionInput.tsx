"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Smile } from "lucide-react";
import { useTranslation } from "@/components/LocaleProvider";
import { DeferredAccountPackPicker } from "@/components/DeferredAccountPackPicker";
import { insertStoryCaptionEmoji } from "@/lib/story-editor";
import { STORY_MAX_CAPTION_LENGTH } from "@/lib/story-limits";
import { cn } from "@/lib/utils";

export function StoryCaptionInput({ value, onChange, isDesktop, keyboardInset }: {
  value: string;
  onChange: (value: string) => void;
  isDesktop: boolean;
  keyboardInset: number;
}) {
  const t = useTranslation();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [limitHit, setLimitHit] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const selection = useRef<{ start: number; end: number } | null>(null);
  const keyboardOpenedPanel = useRef(false);
  const captionHadFocus = useRef(false);
  const composing = useRef(false);

  function rememberSelection() {
    const field = input.current;
    if (field) selection.current = {
      start: field.selectionStart ?? field.value.length,
      end: field.selectionEnd ?? field.value.length,
    };
  }

  useLayoutEffect(() => {
    if (open && keyboardOpenedPanel.current) panel.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.keyCode === 229 || composing.current) return;
      const active = document.activeElement;
      if (!root.current?.contains(active)) { setOpen(false); return; }
      event.preventDefault();
      event.stopPropagation();
      if (captionHadFocus.current && active !== input.current) input.current?.focus({ preventScroll: true });
      else if (active !== input.current) trigger.current?.focus({ preventScroll: true });
      setOpen(false);
    };
    document.addEventListener("pointerdown", onOutside);
    window.addEventListener("keydown", onEscape, true);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      window.removeEventListener("keydown", onEscape, true);
    };
  }, [open]);

  function selectEmoji(emoji: string) {
    const field = input.current;
    if (!field || composing.current) return;
    const active = document.activeElement;
    if (active === field) rememberSelection();
    const range = selection.current ?? { start: field.value.length, end: field.value.length };
    const insert = insertStoryCaptionEmoji(field.value, emoji, range.start, range.end);
    if (!insert) { setLimitHit(true); return; }
    field.setRangeText(insert.emoji, insert.start, insert.end, "end");
    selection.current = { start: insert.caret, end: insert.caret };
    onChange(insert.value);
    setOpen(false);
    // Don't summon a keyboard when the user simply opened emoji on a phone.
    // If already typing (including in picker search), keep editing the caption.
    if (isDesktop || captionHadFocus.current || active?.matches("input")) field.focus({ preventScroll: true });
    else trigger.current?.focus({ preventScroll: true });
  }

  return <div ref={root} className="flex h-full w-full items-center gap-1">
    <input
      ref={input}
      type="text"
      value={value}
      onChange={event => {
        rememberSelection();
        setLimitHit(false);
        onChange(event.target.value);
      }}
      onSelect={rememberSelection}
      onBlur={rememberSelection}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={() => { composing.current = false; rememberSelection(); }}
      placeholder={t("Добавить подпись...")}
      aria-label={t("Добавить подпись...")}
      className="h-full min-w-0 flex-1 select-text bg-transparent text-[16px] text-white outline-none placeholder:text-zinc-400 md:text-[14px]"
      maxLength={STORY_MAX_CAPTION_LENGTH}
    />
    <button ref={trigger} type="button" aria-label={t("Эмодзи для подписи")} aria-haspopup="dialog"
      aria-expanded={open} aria-controls={open ? panelId : undefined}
      onPointerDown={event => {
        if (document.activeElement === input.current) {
          rememberSelection();
          event.preventDefault();
        }
      }}
      onClick={event => {
        if (composing.current) return;
        if (!open) {
          if (document.activeElement === input.current) rememberSelection();
          captionHadFocus.current = document.activeElement === input.current;
          keyboardOpenedPanel.current = event.detail === 0;
          setLimitHit(false);
        }
        setOpen(!open);
      }}
      className={cn("grid h-10 w-11 shrink-0 place-items-center rounded-full text-zinc-300 focus-visible:outline focus-visible:outline-white/70 hover:text-white", open && "text-white")}>
      <Smile size={19} aria-hidden="true" />
    </button>
    {open && <div
      id={panelId}
      ref={panel}
      role="dialog"
      aria-label={t("Эмодзи для подписи")}
      tabIndex={-1}
      data-story-caption-emoji
      data-app-panel
      data-liquid-glass
      style={{ height: `min(292px, 48dvh, max(110px, calc(100dvh - ${keyboardInset + 142}px)))` }}
      className="absolute inset-x-0 bottom-[calc(100%+8px)] z-10 rounded-[24px] border border-white/[0.08] bg-[#181818]/95 px-3 py-2 text-zinc-100 shadow-[0_12px_32px_rgba(0,0,0,.34)] outline-none"
    >
      <DeferredAccountPackPicker kind="emoji" includeDefault standardOnly mobile={!isDesktop} onEmoji={selectEmoji} />
      {limitHit && <span role="status" className="sr-only">{t("Достигнут предел подписи")}</span>}
    </div>}
  </div>;
}
