"use client";

import { useResolvedMedia } from "@/lib/client/use-resolved-media-url";
import { getEncryptedMediaPreview } from "@/lib/client/media-crypto";
import { useTranslation } from "./LocaleProvider";
import { useInView } from "framer-motion";
import { useRef, useEffect, useState } from "react";
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { FileText, Play, X } from "lucide-react";
import { renderEmojiText } from "@/components/EmojiText";
import { emojiPlainText } from "@/lib/custom-emoji";
import type { PollAttachment } from "@/lib/poll";

function Percentage({ value }: { value: number }) {
  const reduced = useReducedMotion();
  const number = useMotionValue(0);
  const label = useTransform(number, current => `${Math.round(current)}%`);
  useEffect(() => {
    if (reduced) { number.set(value); return; }
    const controls = animate(number, value, { duration: 0.42, ease: [0.16, 1, 0.3, 1] });
    return () => controls.stop();
  }, [number, value, reduced]);
  return <motion.span className="block text-[12px] font-semibold tabular-nums leading-5">{label}</motion.span>;
}

export function PollChoice({
  messageId,
  option,
  index,
  percentage,
  selected,
  correct,
  wrong,
  showResults,
  disabled,
  pending,
  attachment,
  onVote,
  onOpenAttachment,
}: {
  messageId?: string;
  option: string;
  index: number;
  percentage: number;
  selected: boolean;
  correct: boolean;
  wrong: boolean;
  showResults: boolean;
  disabled: boolean;
  pending: boolean;
  isMine: boolean;
  attachment?: PollAttachment;
  onVote: () => void;
  onOpenAttachment?: (attachment: PollAttachment) => void;
}) {
  const reduced = useReducedMotion();
  const transition = { duration: reduced ? 0 : 0.25, ease: [0.16, 1, 0.3, 1] as const };
  const color = correct ? "var(--ui-accent-solid)" : wrong ? "#fb7185" : "currentColor";
  const checked = selected || correct || pending;
  const plainLabel = emojiPlainText(option);

  return (
    <motion.div layout="position" transition={transition} className="flex w-full items-center gap-1">
      <motion.button
        data-poll-choice={index}
        type="button"
        tabIndex={disabled ? -1 : 0}
        aria-label={plainLabel}
        aria-pressed={selected}
        disabled={disabled}
        onClick={onVote}
        whileTap={reduced || disabled ? undefined : { scale: 0.985 }}
        transition={transition}
        className="group grid min-w-0 flex-1 grid-cols-[24px_minmax(0,1fr)] items-start gap-2.5 rounded-[13px] px-1.5 py-2 text-left outline-none transition-colors hover:bg-current/[0.05] focus-visible:ring-2 focus-visible:ring-current/30 disabled:cursor-default disabled:hover:bg-transparent"
      >
        <div className="relative grid min-h-5 place-items-center" style={{ color }}>
          <span
            data-poll-checkbox
            data-checked={checked}
            aria-hidden="true"
            style={{ backgroundColor: checked ? color : "transparent", borderColor: checked ? color : undefined }}
            className="isolate grid size-5 place-items-center rounded-[5px] border-[1.5px] border-current/40 transition-colors duration-200 group-hover:border-current/80"
          >
            <AnimatePresence initial={false}>
              {checked && (
                <motion.span
                  key={wrong ? "wrong" : "checked"}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  transition={transition}
                  style={{ color: "#fff", mixBlendMode: correct || wrong ? "normal" : "difference" }}
                >
                  {wrong ? (
                    <X size={14} strokeWidth={2.5} />
                  ) : (
                    <motion.svg width={14} height={14} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="block">
                      <motion.path
                        d="M5 12l4 4L19 6"
                        stroke="currentColor"
                        strokeWidth={2.8}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: reduced ? 0 : 0.2, ease: "easeOut" }}
                      />
                    </motion.svg>
                  )}
                </motion.span>
              )}
            </AnimatePresence>
          </span>
        </div>
        <div className="min-w-0">
          <div className="flex min-h-5 items-start gap-2">
            <span className={`min-w-0 flex-1 break-words text-[14px] leading-5 ${selected || correct ? "font-medium" : "font-normal"}`}>
              {renderEmojiText(option, { messageId, size: 18 })}
            </span>
            <div className="w-10 shrink-0 text-right" style={{ color }}>
              <AnimatePresence initial={false}>
                {showResults && (
                  <motion.span
                    data-poll-result-percentage
                    key="percentage"
                    initial={{ opacity: 0, x: 4 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 4 }}
                    transition={transition}
                    className="block"
                  >
                    <Percentage value={percentage} />
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          </div>
          <motion.div
            aria-hidden
            initial={false}
            animate={{ height: showResults ? 4 : 0, marginTop: showResults ? 7 : 0, opacity: showResults ? 1 : 0 }}
            transition={transition}
            className="overflow-hidden rounded-full bg-current/[0.08]"
          >
            <motion.div
              data-poll-result-bar
              initial={{ scaleX: 0 }}
              animate={{ scaleX: showResults ? percentage / 100 : 0 }}
              transition={{ duration: reduced ? 0 : 0.46, ease: [0.16, 1, 0.3, 1] }}
              style={{ backgroundColor: color, opacity: selected || correct || wrong ? 0.9 : 0.35, transformOrigin: "left" }}
              className="h-full w-full rounded-full"
            />
          </motion.div>
        </div>
      </motion.button>
      {attachment && <PollThumbnail item={attachment} onOpen={onOpenAttachment} />}
    </motion.div>
  );
}

function PollThumbnail({ item, onOpen }: { item: PollAttachment; onOpen?: (item: PollAttachment) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const visible = useInView(button, { margin: "80px" });
  const t = useTranslation();
  const reduced = useReducedMotion();
  const preview = getEncryptedMediaPreview(item.src);
  const [opened, setOpened] = useState(false);
  const { url, expired } = useResolvedMedia(item.src, opened || (visible && !preview && item.kind !== "file"), opened);
  const image = preview || (item.kind === "image" ? url : "");
  return <>
    <button ref={button} type="button" data-poll-attachment={item.index} title={item.name}
      aria-label={item.name || item.kind}
      onClick={event => {
        event.stopPropagation();
        if (item.kind !== "file") return onOpen?.(item);
        setOpened(true);
        dialog.current?.showModal();
        if (!reduced) dialog.current?.animate([{opacity: 0, transform: "scale(.94)"}, {opacity: 1, transform: "scale(1)"}], { duration: 180, easing: "ease-out" });
      }}
      className="relative mr-1.5 grid size-10 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-[10px] bg-current/10 transition-transform active:scale-95">
      {item.kind === "file" ? <FileText size={18}/> : image ? <img src={image} alt="" className="size-full object-cover" loading="lazy" />
        : url ? <video muted playsInline preload="metadata" src={url + "#t=0.01"} className="size-full object-cover" /> : null}
      {item.kind === "video" && <span className="absolute inset-0 grid place-items-center bg-black/30 text-white"><Play size={14} fill="currentColor"/></span>}
    </button>
    {item.kind === "file" && <dialog ref={dialog} onClose={() => setOpened(false)} onClick={e => e.stopPropagation()}
      className="m-auto w-[min(90vw,340px)] rounded-3xl bg-zinc-900 p-6 text-center text-white backdrop:bg-black/70">
      <button type="button" className="absolute right-4 top-4" aria-label={t("Закрыть")} onClick={() => dialog.current?.close()}><X size={20}/></button>
      <FileText className="mx-auto my-4" size={44}/>
      <p className="mb-4 break-all">{item.name || t("Файл")}</p>
      {url ? <a href={url} download={item.name} className="block rounded-full bg-white/10 py-2">{t("Скачать")}</a>
        : expired ? t("Файл недоступен") : t("Загрузка…")}
    </dialog>}
  </>;
}
