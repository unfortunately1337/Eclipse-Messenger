"use client";

import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AArrowDown } from "lucide-react";
import { useLanguage, useTranslation } from "@/components/LocaleProvider";
import { apiRequest, ApiRequestError } from "@/lib/client/http";
import { SmoothContentUpdate } from "@/components/SmoothContentUpdate";

const SpeechProviders = createContext<string[]>([]);

export function TranscriptProvider({ providers, children }: { providers: string[]; children: ReactNode }) {
  return <SpeechProviders.Provider value={providers}>{children}</SpeechProviders.Provider>;
}

export function useTranscript(src: string, durationMs: number, circle = false, mine = false, mineGradientStyle?: CSSProperties) {
  const t = useTranslation();
  const { locale } = useLanguage();
  const providers = useContext(SpeechProviders);
  const enabled = src && providers.length > 0;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function request() {
    if (active.current) return;
    if (durationMs > 300000) return setError(t("Поддерживаются записи до 5 минут"));
    const controller = new AbortController();
    const signal = controller.signal;
    active.current = controller;
    setError("");
    setBusy(true);
    try {
      const { speechPcm } = await import("@/lib/client/transcription-audio");
      const body = await speechPcm(src, signal);
      const query = new URLSearchParams({ provider: "Eclipse", lang: locale });
      const result = await apiRequest<{ text: string }>("/api/transcription?" + query, {
        method: "POST", body, headers: { "Content-Type": "application/octet-stream" }, signal, timeoutMs: 600000,
      });
      setText(result.text);
    } catch (reason) {
      if (!signal.aborted) setError(reason instanceof ApiRequestError ? t(reason.message) :
        reason instanceof RangeError ? t("Поддерживаются записи до 5 минут") : t("Не удалось расшифровать запись"));
    } finally {
      active.current = null;
      setBusy(false);
    }
  }

  const toggle = enabled ? <button className="asr-toggle" type="button" aria-expanded={open}
        title={open ? t("Свернуть") : t("Расшифровать")} aria-label={open ? t("Свернуть") : t("Расшифровать")}
        onClick={event => {
          event.stopPropagation();
          if (!open && !text) void request();
          setOpen(!open);
        }}><AArrowDown size={19} strokeWidth={2} /></button> : null;
  const panel = enabled ? <div className={circle ? "asr-circle" : "asr-voice"} data-mine={mine} onClick={e => e.stopPropagation()}>
    <div className="asr-reveal" data-open={open} inert={!open}>
      <div><SmoothContentUpdate enabled={open} revision={text || error || (busy ? "busy" : "ready")}>
        <div className="asr-body" data-circle-transcript={circle || undefined} style={circle && mine ? mineGradientStyle : undefined} aria-live="polite">
          {text || (busy ? <span className="asr-busy">
            <span>{t("Расшифровываем...")}</span>
            <span aria-hidden="true">{t("Разбираем слова...")}</span>
            <span aria-hidden="true">{t("Ещё чуть-чуть...")}</span>
          </span> :
            error && <div role="alert">{error}</div>)}
        </div>
      </SmoothContentUpdate></div>
    </div>
  </div> : null;
  return { toggle, panel };
}
