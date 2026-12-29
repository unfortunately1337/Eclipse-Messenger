"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { SecretSetupIcon } from "./SecretSetupIcon";
import { useTranslation } from "@/components/LocaleProvider";
import { showAppToast } from "@/lib/client/app-toast";
import { cn } from "@/lib/utils";

export type SecretChatSetupWizardProps = {
  days: number; hours: number; minutes: number;
  onDaysChange: (value: number) => void; onHoursChange: (value: number) => void; onMinutesChange: (value: number) => void;
  initialCodeword?: string; busy: boolean; canCreate: boolean;
  onCreate: (codeword: string) => Promise<void>; onInfo?: () => void;
};
export function SecretChatSetupWizard({ days, hours, minutes, onDaysChange, onHoursChange, onMinutesChange, initialCodeword = "", busy, canCreate, onCreate, onInfo }: SecretChatSetupWizardProps) {
  const t = useTranslation(), reduced = useReducedMotion();
  const [step, setStep] = useState<"lifetime" | "codeword">("lifetime");
  const [custom, setCustom] = useState(false), [editingWord, setEditingWord] = useState(false), [word, setWord] = useState(initialCodeword);
  const [pending, setPending] = useState(false), inFlight = useRef(false);
  const disabled = busy || pending;
  const lifetime = days * 86400 + hours * 3600 + minutes * 60;
  const valid = lifetime > 0 && lifetime <= 31 * 86400;
  const primary = "flex h-12 w-full items-center justify-center rounded-full px-4 text-[14px] font-semibold transition-[opacity,transform] active:scale-[.98] disabled:cursor-default disabled:opacity-45";
  async function create(codeword: string) {
    if (disabled || inFlight.current || !canCreate || !valid) return;
    inFlight.current = true; setPending(true);
    try { await onCreate(codeword.trim()); }
    catch (error) { showAppToast({ type: "error", title: error instanceof Error ? error.message : t("Не удалось выполнить действие") }); }
    finally { inFlight.current = false; setPending(false); }
  }
  return <div data-secret-chat-setup className="flex min-h-0 flex-1 flex-col">
    <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pb-4">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} data-secret-setup-step={step} initial={{ opacity: 0, x: reduced ? 0 : 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: reduced ? 0 : -10 }} transition={{ duration: reduced ? 0 : .2, ease: [.22, 1, .36, 1] }}>
          <div className="flex flex-col items-center pt-9 pb-6 text-center">
            <motion.div key={step} initial={{ scale: reduced ? 1 : .9 }} animate={{ scale: 1 }} className="mb-5 grid h-16 w-16 place-items-center" style={{ color: "var(--ui-accent-text,var(--ui-accent-solid,#8052d9))" }}>
              <SecretSetupIcon step={step} />
            </motion.div>
            <h3 className="text-[21px] font-semibold leading-tight tracking-[-.4px] text-zinc-100">{t(step === "lifetime" ? "Общение на время" : "Кодовое слово")}</h3>
            <p className="mt-3 max-w-[310px] text-[13px] leading-[1.65] text-zinc-400">{t(step === "lifetime" ? "Выберите, сколько будет существовать чат. Таймер начнётся, когда собеседник примет приглашение." : "Отправьте кодовое слово отдельным сообщением — чат и переписка удалятся у обоих участников. Это не пароль для входа в чат.")}{step === "lifetime" ? <> {t("По окончании срока чат и его сообщения удалятся у обоих участников.")}</> : null}</p>
          </div>
          {step === "lifetime" ? <>
            <div className="grid grid-cols-2 gap-2.5">{[
              { label: "10 мин", d: 0, h: 0, m: 10 }, { label: "1 час", d: 0, h: 1, m: 0 },
              { label: "12 часов", d: 0, h: 12, m: 0 }, { label: "1 день", d: 1, h: 0, m: 0 },
              { label: "1 неделя", d: 7, h: 0, m: 0 }, { label: "1 месяц", d: 30, h: 0, m: 0 },
            ].map(preset => { const selected = days === preset.d && hours === preset.h && minutes === preset.m; return <button key={preset.label} type="button" aria-pressed={selected} disabled={disabled} onClick={() => { onDaysChange(preset.d); onHoursChange(preset.h); onMinutesChange(preset.m); }}
              className="h-11 rounded-full border-0 text-[13px] font-medium text-zinc-300 transition-[background-color,transform] active:scale-[.98]"
              style={{ background: selected ? "var(--ui-accent-bg-strong,rgba(128,82,217,.18))" : "var(--ui-soft-surface,rgba(255,255,255,.05))", ...(selected ? { color: "var(--ui-accent-text,var(--ui-accent-solid,#8052d9))" } : {}) }}>{t(preset.label)}</button>; })}</div>
            <button type="button" aria-expanded={custom} onClick={() => setCustom(value => !value)} disabled={disabled} className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 text-[12px] font-medium text-zinc-400">{t("Свой срок")}<ChevronDown size={14} className={cn("transition-transform", custom && "rotate-180")} /></button>
            <AnimatePresence initial={false}>{custom && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: reduced ? 0 : .2 }} className="overflow-hidden"><div className="grid grid-cols-3 gap-2 pb-3">{[
              { label: "Дни", value: days, max: 30, set: onDaysChange }, { label: "Часы", value: hours, max: 23, set: onHoursChange }, { label: "Минуты", value: minutes, max: 59, set: onMinutesChange },
            ].map(field => <label key={field.label} className="block min-w-0 text-center text-[11px] font-medium text-zinc-400">{t(field.label)}<select aria-label={t(field.label)} value={field.value} disabled={disabled} onChange={event => field.set(Number(event.target.value))} className="mt-1.5 h-11 w-full rounded-full border-0 bg-[var(--ui-soft-surface,rgba(255,255,255,.07))] px-2 text-center text-[14px] font-semibold text-zinc-100 outline-none">{Array.from({ length: field.max + 1 }, (_, value) => <option key={value} value={value}>{value}</option>)}</select></label>)}</div></motion.div>}</AnimatePresence>
            {!valid && <p role="alert" className="mt-2 text-center text-[12px] text-red-500">{t("Время жизни чата должно быть больше нуля.")}</p>}
          </> : <>
            <div className="rounded-[20px] bg-[var(--ui-soft-surface,rgba(255,255,255,.05))] p-4 text-[13px] leading-6 text-zinc-400">{t("Выберите редкое слово или фразу, которую не используете в обычном разговоре. Кодовое слово можно не устанавливать.")}</div>
            <AnimatePresence initial={false}>{editingWord && <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: reduced ? 0 : .2 }} className="overflow-hidden"><label className="mt-5 block text-[12px] font-medium text-zinc-400">{t("Кодовое слово")}<input autoFocus autoComplete="off" maxLength={100} disabled={disabled} value={word} onChange={event => setWord(event.target.value)} placeholder={t("Введите слово или фразу")} className="mt-2 h-12 w-full rounded-[15px] border border-[var(--ui-line,rgba(255,255,255,.12))] bg-[var(--ui-soft-surface,rgba(255,255,255,.05))] px-4 text-[14px] text-zinc-100 outline-none focus:border-[var(--ui-accent-solid)]" /></label></motion.div>}</AnimatePresence>
          </>}
        </motion.div>
      </AnimatePresence>
    </div>
    <div data-secret-chat-setup-actions className="shrink-0 px-5 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]">
      {step === "lifetime" ? <button type="button" className={primary} style={{ background: "var(--ui-accent-solid,#8052d9)", color: "var(--ui-accent-contrast,#ffffff)" }} disabled={disabled || !valid || !canCreate} onClick={() => setStep("codeword")}>{t("Далее")}</button> : <>
        <button type="button" className={primary} style={{ background: "var(--ui-accent-solid,#8052d9)", color: "var(--ui-accent-contrast,#ffffff)" }} disabled={disabled || !canCreate || !valid || (editingWord && !word.trim())} onClick={() => editingWord ? void create(word) : setEditingWord(true)}>{t(editingWord ? "Начать секретный чат" : "Установить")}</button>
        <button type="button" disabled={disabled || !canCreate || !valid} onClick={() => void create("")} className="mt-2 h-10 w-full rounded-full text-[13px] font-medium text-zinc-400 transition-opacity hover:opacity-75 disabled:opacity-40">{t("Пропустить")}</button>
      </>}
      {onInfo && step === "lifetime" && <button type="button" onClick={onInfo} className="mt-2 h-9 w-full text-[12px] font-medium text-zinc-400">{t("Как это работает?")}</button>}
    </div>
  </div>;
}
