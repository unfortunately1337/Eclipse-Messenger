"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { FileText, Image as ImageIcon, Paperclip, Smile as FaceSlightlySmiling, X } from "lucide-react";
import { EmojiComposer, type EmojiComposerHandle } from "./EmojiComposer";
import TextEmojiPicker from "./TextEmojiPicker";
import { useTranslation } from "./LocaleProvider";
import type { PollFile } from "@/lib/poll";

const tool = "grid size-8 shrink-0 place-items-center rounded-full text-zinc-400 transition-colors hover:bg-current/10 hover:text-zinc-100 aria-expanded:text-[var(--ui-accent-solid)]";

function DraftPreview({ attachment }: { attachment: PollFile }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (attachment.kind === "file") return;
    const src = URL.createObjectURL(attachment.file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [attachment]);
  if (!url || attachment.kind === "file") return <FileText size={17} />;
  return attachment.kind === "video"
    ? <video muted playsInline preload="metadata" src={url + "#t=0.01"} className="size-full object-cover" />
    : <img alt="" src={url} className="size-full object-cover" />;
}

export function PollField({ value, onChange, label, attachment, onAttach, limit }: {
  value: string; label: string; limit: number; onChange: (value: string) => void;
  attachment?: PollFile; onAttach?: (value?: PollFile) => void;
}) {
  const t = useTranslation();
  const editor = useRef<EmojiComposerHandle>(null);
  const container = useRef<HTMLDivElement>(null);
  const attachBtnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const media = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [panel, setPanel] = useState<"emoji" | "attach" | null>(null);
  const [focused, setFocused] = useState(false);
  const [menuPos, setMenuPos] = useState<{ left: number; top?: number; bottom?: number; openAbove: boolean } | null>(null);
  const reduced = useReducedMotion();

  const showTools = focused || Boolean(panel) || Boolean(onAttach && (value.length > 0 || attachment));

  useLayoutEffect(() => {
    if (panel !== "attach") {
      setMenuPos(null);
      return;
    }
    const updatePos = () => {
      const btn = attachBtnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const menuWidth = 200;
      const menuHeight = 96;
      const openAbove = rect.top > menuHeight + 24;
      const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
      if (openAbove) {
        setMenuPos({ left, bottom: window.innerHeight - rect.top + 8, openAbove: true });
      } else {
        setMenuPos({ left, top: rect.bottom + 8, openAbove: false });
      }
    };
    updatePos();
    window.addEventListener("scroll", updatePos, true);
    window.addEventListener("resize", updatePos);
    return () => {
      window.removeEventListener("scroll", updatePos, true);
      window.removeEventListener("resize", updatePos);
    };
  }, [panel]);

  useEffect(() => {
    if (!panel) return;
    function outside(e: PointerEvent) {
      const target = e.target as Node | null;
      if (!target) return;
      if (container.current?.contains(target) || menuRef.current?.contains(target)) return;
      setPanel(null);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        setPanel(null);
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [panel]);

  function pick(input: HTMLInputElement, asMedia: boolean) {
    const chosen = input.files?.[0];
    input.value = "";
    if (!chosen) return;
    const kind = !asMedia ? "file" : chosen.type.startsWith("video/") ? "video" : chosen.type.startsWith("image/") ? "image" : "file";
    onAttach?.({ file: chosen, kind });
    setPanel(null);
  }

  return (
    <div
      ref={container}
      className="min-w-0 flex-1"
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={event => {
        const next = event.relatedTarget as Node | null;
        if (next && (container.current?.contains(next) || menuRef.current?.contains(next))) return;
        setFocused(false);
      }}
      onKeyDown={event => {
        if (panel && event.key === "Escape") {
          event.stopPropagation();
          setPanel(null);
        }
      }}
    >
      <div className="flex min-h-11 items-center rounded-[14px] border border-current/10 bg-current/[0.04] pl-3 pr-1 transition-colors focus-within:border-[var(--ui-accent-solid)]">
        <EmojiComposer
          ref={editor}
          value={value}
          onValueChange={text => onChange(text.replace(/[\r\n]/g, " "))}
          placeholder={label}
          onKeyDown={event => {
            if (event.key === "Enter") event.preventDefault();
          }}
          className="max-h-24 min-w-0 flex-1 overflow-y-auto text-[13.5px] outline-none"
        />
        {attachment && (
          <button
            type="button"
            title={attachment.file.name}
            aria-label={t("Удалить вложение")}
            className="relative mr-1 grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-current/10"
            onMouseDown={e => e.preventDefault()}
            onClick={() => onAttach?.()}
          >
            <DraftPreview attachment={attachment} />
            <X className="absolute right-0 top-0 rounded-full bg-black/70 text-white" size={13} />
          </button>
        )}
        <AnimatePresence initial={false}>
          {showTools && (
            <motion.div
              key="poll-field-tools"
              initial={reduced ? false : { opacity: 0, width: 0, scale: 0.9 }}
              animate={{ opacity: 1, width: "auto", scale: 1 }}
              exit={reduced ? undefined : { opacity: 0, width: 0, scale: 0.9 }}
              transition={{ duration: reduced ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="flex shrink-0 items-center overflow-hidden"
            >
              <button
                type="button"
                className={tool}
                aria-label={t("Эмодзи") + " · " + label}
                aria-expanded={panel === "emoji"}
                onMouseDown={e => e.preventDefault()}
                onClick={() => {
                  editor.current?.blur();
                  setPanel(panel === "emoji" ? null : "emoji");
                }}
              >
                <FaceSlightlySmiling size={19} />
              </button>
              {onAttach && (
                <button
                  ref={attachBtnRef}
                  type="button"
                  className={tool}
                  aria-label={t("Прикрепить") + " · " + label}
                  aria-expanded={panel === "attach"}
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => setPanel(panel === "attach" ? null : "attach")}
                >
                  <Paperclip size={18} />
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        {onAttach && (
          <>
            <input hidden ref={media} type="file" accept="image/*,video/*" onChange={event => pick(event.target, true)} />
            <input hidden ref={file} type="file" onChange={event => pick(event.target, false)} />
          </>
        )}
      </div>
      {value.length > limit && <div className="text-right text-xs text-red-400">{value.length}/{limit}</div>}
      <AnimatePresence initial={false}>
        {panel === "emoji" && (
          <motion.div
            key="emoji"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.18 }}
            className="overflow-hidden"
            onAnimationComplete={() => {
              container.current?.scrollIntoView({ block: "nearest", behavior: reduced ? "instant" : "smooth" });
            }}
          >
            <div
              className="mt-2 h-[min(290px,42dvh)] overflow-hidden rounded-[18px] bg-black/[0.18] p-2 [html.light_&]:bg-black/[0.05]"
            >
              <TextEmojiPicker mobile={window.innerWidth < 768} onSelect={text => editor.current?.insertText(text, false)} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {panel === "attach" && menuPos && (
            <motion.div
              ref={menuRef}
              key="poll-attach-menu"
              data-liquid-glass
              initial={{ opacity: 0, scale: 0.92, y: menuPos.openAbove ? 6 : -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: menuPos.openAbove ? 4 : -4 }}
              transition={{ duration: reduced ? 0 : 0.14, ease: "easeOut" }}
              style={{
                position: "fixed",
                left: menuPos.left,
                ...(menuPos.top !== undefined ? { top: menuPos.top } : {}),
                ...(menuPos.bottom !== undefined ? { bottom: menuPos.bottom } : {}),
                zIndex: 160,
                transformOrigin: menuPos.openAbove ? "bottom right" : "top right",
                backgroundColor: "var(--material-menu-glass, rgba(28, 28, 32, 0.92))",
                color: "var(--ui-ink, #fafafa)",
              }}
              className="pointer-events-auto flex min-w-[200px] flex-col items-stretch gap-0.5 rounded-[22px] border border-white/10 p-1.5 shadow-[0_18px_42px_rgba(0,0,0,0.38)] backdrop-blur-[16px]"
            >
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => media.current?.click()}
                className="flex h-9 w-full items-center gap-3 rounded-[12px] px-2.5 text-left text-[13.5px] font-medium transition-all duration-150 hover:bg-current/[0.08] active:scale-[0.98]"
              >
                <ImageIcon size={18} className="shrink-0 opacity-80" />
                <span>{t("Фото или видео")}</span>
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => file.current?.click()}
                className="flex h-9 w-full items-center gap-3 rounded-[12px] px-2.5 text-left text-[13.5px] font-medium transition-all duration-150 hover:bg-current/[0.08] active:scale-[0.98]"
              >
                <Paperclip size={18} className="shrink-0 opacity-80" />
                <span>{t("Файл")}</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}
