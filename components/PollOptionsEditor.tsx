"use client";

import { PollField } from "./PollField";
import type { PollFile } from "@/lib/poll";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Plus, X } from "lucide-react";
import { useTranslation } from "@/components/LocaleProvider";

export function PollOptionsEditor({ options, onChange, quizMode, correctIndices, onCorrectChange, files, setFiles }: {
  options: string[];
  onChange: (options: string[]) => void;
  quizMode: boolean;
  correctIndices: number[];
  onCorrectChange: (indices: number[]) => void;
  files: (PollFile | undefined)[];
  setFiles: (files: (PollFile | undefined)[]) => void;
}) {
  const t = useTranslation();
  const prefix = useId();
  const [ids, setIds] = useState(() => options.map((_, index) => `${prefix}-${index}`));
  const nextId = useRef(options.length);
  const focusId = useRef<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const transition = { duration: reduced ? 0 : 0.23, ease: [0.16, 1, 0.3, 1] as const };

  useLayoutEffect(() => {
    if (!focusId.current) return;
    const input = list.current?.querySelector<HTMLElement>(`[data-poll-option-id="${CSS.escape(focusId.current)}"] [role=textbox]`);
    input?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => input?.scrollIntoView({ block: "nearest", behavior: reduced ? "instant" : "smooth" }));
    focusId.current = null;
    return () => cancelAnimationFrame(frame);
  }, [ids, reduced]);

  function add() {
    if (options.length >= 10) return;
    const id = `${prefix}-${nextId.current++}`;
    focusId.current = id;
    setIds(previous => [...previous, id]);
    onChange([...options, ""]);
  }

  function remove(index: number) {
    if (options.length <= 2) return;
    setIds(previous => previous.filter((_, i) => i !== index));
    onChange(options.filter((_, i) => i !== index));
    setFiles(files.filter((_, i) => i !== index));
    onCorrectChange(correctIndices.filter(i => i !== index).map(i => i > index ? i - 1 : i));
  }

  return <div data-poll-options-editor className="min-w-0">
    <div className="mb-2 flex items-center justify-between gap-3">
      <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">{t("Варианты ответа")}</span>
      <span className="text-[11px] tabular-nums text-zinc-500">{options.length}/10</span>
    </div>
    <div ref={list} className="min-w-0">
      <AnimatePresence initial={false}>
        {options.map((option, index) => <motion.div key={ids[index]} data-poll-option-id={ids[index]}
          layout="position" initial={{ height: 0, opacity: 0, y: -6 }} animate={{ height: "auto", opacity: 1, y: 0 }}
          exit={{ height: 0, opacity: 0, y: -4, pointerEvents: "none" }} transition={transition} className="overflow-hidden">
          <div className="flex min-h-11 items-start gap-1 pb-2">
            <AnimatePresence initial={false}>
              {quizMode && <motion.button key="correct" type="button" aria-label={`${t("Выбрать как правильный")}: ${index + 1}`}
                onClick={() => onCorrectChange(correctIndices.includes(index) ? correctIndices.filter(i => i !== index) : [...correctIndices, index])}
                initial={{ width: 0, opacity: 0 }} animate={{ width: 24, opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={transition}
                role="checkbox" aria-checked={correctIndices.includes(index)}
                className={`mt-2.5 grid size-6 shrink-0 place-items-center rounded-[6px] border transition-colors ${correctIndices.includes(index) ? "border-[var(--ui-accent-solid)] bg-[var(--ui-accent-solid)] text-white" : "border-white/20 text-transparent hover:border-white/40"}`}>
                <Check size={14} strokeWidth={3} />
              </motion.button>}
            </AnimatePresence>
            <PollField label={t("Вариант {0}", { 0: index + 1 })} value={option} limit={100}
              onChange={text => onChange(options.map((value, i) => i === index ? text : value))}
              attachment={files[index]} onAttach={file => setFiles(options.map((_, i) => i === index ? file : files[i]))} />
            {options.length > 2 && <button type="button" aria-label={`${t("Удалить")} ${t("Вариант {0}", { 0: index + 1 })}`} onClick={() => remove(index)}
              className="mt-1.5 grid size-8 shrink-0 place-items-center rounded-full text-zinc-500 transition-colors hover:bg-red-400/10 hover:text-red-400"><X size={16} /></button>}
          </div>
        </motion.div>)}
      </AnimatePresence>
    </div>
    <motion.button layout="position" type="button" onClick={add} disabled={options.length >= 10} transition={transition}
      className="mt-1 flex h-10 w-full items-center gap-2.5 rounded-[14px] px-3.5 text-left text-[13px] font-medium text-zinc-200 transition-colors hover:bg-white/[0.06] disabled:cursor-default disabled:opacity-30">
      <Plus size={18} className="shrink-0" /><span>{t("Добавить вариант")}</span>
    </motion.button>
  </div>;
}
