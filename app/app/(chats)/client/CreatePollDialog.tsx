"use client";

import type { TranslationValues } from "@/lib/i18n/translate";
import { LiquidSwitch } from "@/components/ui/liquid-switch";
import { PollOptionsEditor } from "@/components/PollOptionsEditor";
import { PollField } from "@/components/PollField";
import type { PollFile } from "@/lib/poll";
import { memo, useState, useRef, useEffect } from "react";
import { Link as LinkIcon, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ConfirmationSheet } from "@/components/ui/confirmation-sheet";
import { Button } from "@/components/ui/button";
import { appToast as toast } from "@/lib/client/app-toast";
import { sanitizeExternalUrl } from "@/lib/client/safe-content";
import { PANEL_EASE, PANEL_TRANSITION, prioritizePanelTransition } from "@/lib/client/panel-motion";
import styles from "./CreatePollDialog.module.css";

export interface CreatePollDialogProps {
  pollDialogOpen: boolean;
  setPollDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  t: (source: string, values?: TranslationValues | undefined) => string;
  pollQuestion: string;
  setPollQuestion: React.Dispatch<React.SetStateAction<string>>;
  pollOptions: string[];
  setPollOptions: React.Dispatch<React.SetStateAction<string[]>>;
  pollQuizMode: boolean;
  pollCorrectIndices: number[];
  setPollCorrectIndices: React.Dispatch<React.SetStateAction<number[]>>;
  setPollQuizMode: React.Dispatch<React.SetStateAction<boolean>>;
  pollExpiresInHours: number | null;
  setPollExpiresInHours: React.Dispatch<React.SetStateAction<number | null>>;
  sendPollMessage: (question: string, options: string[], quizMode: boolean, draft: import("@/lib/poll").PollDraft, expiresInHours: number | null) => Promise<void>;
  externalLinkPrompt: { url: string; host: string; } | null;
  setExternalLinkPrompt: React.Dispatch<React.SetStateAction<{ url: string; host: string; } | null>>;
}

export const CreatePollDialog = memo(function CreatePollDialog({ pollDialogOpen, setPollDialogOpen, t, pollQuestion, setPollQuestion, pollOptions, setPollOptions, pollQuizMode, pollCorrectIndices, setPollCorrectIndices, setPollQuizMode, pollExpiresInHours, setPollExpiresInHours, sendPollMessage, externalLinkPrompt, setExternalLinkPrompt }: CreatePollDialogProps) {
  const reduced = useReducedMotion();
  const [files, setFiles] = useState<(PollFile | undefined)[]>([]);
  const [multiple, setMultiple] = useState(false);
  const [allowChange, setAllowChange] = useState(true);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  useEffect(() => {
    if (!pollDialogOpen) {
      setFiles([]);
      setMultiple(false);
      setAllowChange(true);
    }
  }, [pollDialogOpen]);
  return (
    <AnimatePresence>
      {pollDialogOpen ? (
        <motion.div
          className="fixed inset-0 z-[96] flex items-center justify-center p-4"
        >
          <motion.button
            type="button"
            className="absolute inset-0 bg-black/80"
            disabled={busy} onClick={() => setPollDialogOpen(false)}
            aria-label={t("Закрыть")}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.15, ease: PANEL_EASE }}
          />
          <motion.div
            data-liquid-glass className="app-panel-surface relative max-h-[calc(100dvh-32px)] w-full max-w-[420px] overflow-y-auto no-scrollbar rounded-[28px] bg-[#181818]/96 p-6 text-white shadow-[0_32px_80px_rgba(0,0,0,0.65)] ring-1 ring-white/10 backdrop-blur-2xl flex flex-col gap-4.5"
            initial={{ opacity: 0, transform: reduced ? "none" : "translateY(12px) scale(.96)" }}
            animate={{ opacity: 1, transform: reduced ? "none" : "translateY(0px) scale(1)" }}
            exit={{ opacity: 0, transform: reduced ? "none" : "translateY(8px) scale(.98)" }}
            transition={reduced ? { duration: 0 } : PANEL_TRANSITION}
            onAnimationStart={reduced ? undefined : () => prioritizePanelTransition(PANEL_TRANSITION.duration * 1000)}
          >
            <button
              type="button"
              disabled={busy} onClick={() => setPollDialogOpen(false)}
              className="absolute right-4 top-4 z-10 grid h-8 w-8 place-items-center rounded-full text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <X size={16} />
            </button>

            <div className="flex flex-col gap-0.5">
              <h3 className="text-lg font-bold text-zinc-100">{t("Создать опрос")}</h3>
            </div>

            <fieldset disabled={busy} inert={busy} className="flex min-w-0 shrink-0 flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">{t("Вопрос")}</label>
              <PollField label={t("Задайте вопрос")} value={pollQuestion} onChange={setPollQuestion} limit={255} />
            </div>

            <PollOptionsEditor options={pollOptions} onChange={setPollOptions} quizMode={pollQuizMode} correctIndices={pollCorrectIndices} onCorrectChange={setPollCorrectIndices} files={files} setFiles={setFiles} />

            <section className="grid gap-3 border-t border-current/10 pt-3">
              <h4 className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400">{t("Настройки")}</h4>
              {[
                {
                  label: t("Правильный ответ"),
                  hint: t("Режим викторины: отметьте один или несколько верных вариантов."),
                  checked: pollQuizMode,
                  change: (next: boolean) => {
                    setPollQuizMode(next);
                    setPollCorrectIndices([]);
                  },
                },
                {
                  label: t("Несколько ответов"),
                  hint: t("Участники смогут выбрать сразу несколько вариантов."),
                  checked: multiple,
                  change: setMultiple,
                },
                {
                  label: t("Изменение ответа"),
                  hint: t("Разрешить переголосовать или снять свой голос."),
                  checked: allowChange,
                  change: setAllowChange,
                },
              ].map(({ label, hint, checked, change }) => (
                <div key={label} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium leading-tight">{label}</div>
                    <p className="mt-0.5 text-[11.5px] leading-snug text-zinc-400">{hint}</p>
                  </div>
                  <LiquidSwitch checked={checked} ariaLabel={label} onChange={change} />
                </div>
              ))}
            </section>
            {/* Expiry Selector */}
            <div className="flex items-center justify-between border-t border-white/[0.06] pt-3.5">
              <span className="text-[13px] font-semibold text-zinc-100">{t("Время жизни опроса")}</span>
              <select
                value={pollExpiresInHours ?? 24}
                onChange={(e) => {
                  setPollExpiresInHours(Number(e.target.value));
                }}
                className="rounded-xl bg-[#222222] border border-white/8 text-[12.5px] text-zinc-200 px-3 py-1.5 focus:outline-none hover:border-white/12 transition-all cursor-pointer"
              >
                <option value="1">{t("1 час")}</option>
                <option value="8">{t("8 часов")}</option>
                <option value="24">{t("24 часа")}</option>
                <option value="168">{t("7 дней")}</option>
              </select>
            </div>

            </fieldset>
            <Button
              type="button"
              variant="ghost"
              disabled={
                busy || !pollQuestion.trim() || pollQuestion.length > 255 ||
                pollOptions.some((o, i) => o.length > 100 || (!o.trim() && (files[i] || pollCorrectIndices.includes(i)))) ||
                pollOptions.filter((o) => o.trim()).length < 2 ||
                (pollQuizMode && !pollCorrectIndices.length)
              }
              onClick={async () => {
                if (sending.current) return;
                sending.current = true;
                setBusy(true);
                try {
                  await sendPollMessage(pollQuestion, pollOptions, pollQuizMode, {
                    files, multiple, allowChange, correctIndices: pollCorrectIndices,
                  }, pollExpiresInHours);
                  setPollDialogOpen(false);
                } catch {
                  toast.error(t("Не удалось отправить опрос"));
                } finally {
                  sending.current = false;
                  setBusy(false);
                }
              }}
              className={`mt-2 w-full ${styles.submit}`}
            >
              {busy ? t("Отправка…") : t("Отправить опрос")}</Button>
          </motion.div>
        </motion.div>
      ) : null}

      {externalLinkPrompt ? (
        <ConfirmationSheet
          open
          onOpenChange={(open) => { if (!open) setExternalLinkPrompt(null); }}
          title={t("Возможный риск перехода")}
          description={<>{t("Ссылка ведет на внешний сайт")}{" "}<span className="font-semibold">{externalLinkPrompt.host}</span>{t(". Это может быть мошеннический ресурс. Не вводите пароль, коды подтверждения и данные карты, если не уверены в сайте.")}</>}
          actionLabel={t("Перейти")}
          actionIcon={LinkIcon}
          actionClassName="text-[var(--ui-accent-solid,#c4b5fd)] hover:text-[var(--ui-accent-solid,#c4b5fd)]"
          zIndex={300}
          onAction={() => {
            const safeUrl = sanitizeExternalUrl(externalLinkPrompt.url);
            if (safeUrl) window.open(safeUrl, "_blank", "noopener,noreferrer");
            else toast.error(t("Недопустимая или небезопасная ссылка"));
            setExternalLinkPrompt(null);
          }}
        />
      ) : null}
    </AnimatePresence>
  );
});
