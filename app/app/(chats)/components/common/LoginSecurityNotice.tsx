"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Dialog } from "radix-ui";
import { ShieldCheckIcon } from "@/components/ui/animated-shield-check";
import { useLanguage, useTranslation } from "@/components/LocaleProvider";
import { apiRequest } from "@/lib/client/http";
import { acquireRealtime } from "@/lib/client/realtime/connection";
import { showAppToast } from "@/lib/client/app-toast";
import { getProfileMenuVisualStyle } from "@/lib/client/panel-visual";

type PendingLogin = { sessionId: string; createdAt: string; userAgent: string | null; ip: string | null };
type ReviewState = { pending: PendingLogin[] };
type Incident = { until: string; countdownEnds: number };

export function LoginSecurityNotice({ userId, isMobile }: { userId: string; isMobile: boolean }) {
  const t = useTranslation(), { locale } = useLanguage(), reduced = useReducedMotion();
  const [pending, setPending] = useState<PendingLogin[]>([]);
  const [busy, setBusy] = useState(false);
  const [incident, setIncident] = useState<Incident | null>(null);
  const [seconds, setSeconds] = useState(5);
  const mounted = useRef(false), request = useRef<AbortController | null>(null), refreshing = useRef(false), rerun = useRef(false);
  const refresh = useCallback(async function refreshState() {
    if (document.hidden || !mounted.current) return;
    if (refreshing.current) { rerun.current = true; return; }
    refreshing.current = true;
    const abort = new AbortController(); request.current = abort;
    try {
      const state = await apiRequest<ReviewState>("/api/settings/security/login-review", { signal: abort.signal });
      if (mounted.current) setPending(state.pending);
    } catch { /* Reconnect/focus retries without hiding an existing warning. */ }
    finally { refreshing.current = false; if (rerun.current && mounted.current) { rerun.current = false; void refreshState(); } }
  }, []);
  useEffect(() => {
    mounted.current = true; queueMicrotask(() => { void refresh(); });
    const realtime = acquireRealtime(userId), update = () => { void refresh(); };
    ["connected", "resync", "session:created", "session:destroyed", "security:login-reviewed"].forEach(name => realtime.bind(name, update));
    const timer = window.setInterval(update, 60_000);
    window.addEventListener("focus", update); window.addEventListener("eclipse:sessions-changed", update); document.addEventListener("visibilitychange", update);
    return () => { mounted.current = false; request.current?.abort(); realtime.disconnect(); clearInterval(timer); window.removeEventListener("focus", update); window.removeEventListener("eclipse:sessions-changed", update); document.removeEventListener("visibilitychange", update); };
  }, [refresh, userId]);
  useEffect(() => {
    if (!incident) return;
    const tick = () => setSeconds(Math.max(0, Math.ceil((incident.countdownEnds - Date.now()) / 1000)));
    tick(); const timer = window.setInterval(tick, 200); return () => clearInterval(timer);
  }, [incident]);
  const review = async (login: PendingLogin, decision: "allow" | "reject") => {
    if (busy) return; setBusy(true);
    try {
      const result = await apiRequest<{ decision: "allow" | "reject" | "terminate"; restrictedUntil: string | null }>("/api/settings/security/login-review", { method: "POST", body: JSON.stringify({ sessionId: login.sessionId, decision }) });
      if (!mounted.current) return;
      setPending(items => items.filter(item => item.sessionId !== login.sessionId));
      if (result.decision === "reject" && result.restrictedUntil) { setSeconds(5); setIncident({ until: result.restrictedUntil, countdownEnds: Date.now() + 5000 }); }
      else showAppToast({ title: t(result.decision === "allow" ? "Вход разрешён" : "Сессия завершена"), type: "success", icon: "shield-check" });
      window.dispatchEvent(new Event("eclipse:sessions-changed"));
    } catch (error) {
      if (mounted.current) { showAppToast({ title: t(error instanceof Error ? error.message : "Не удалось проверить вход"), type: "error" }); void refresh(); }
    } finally { if (mounted.current) setBusy(false); }
  };
  const login = pending[0];
  const device = login?.userAgent?.match(/iPhone|iPad|Android|Windows|Macintosh|Linux/i)?.[0] ?? t("Новое устройство");
  const transition = { duration: reduced ? 0 : .22, ease: [.22, 1, .36, 1] as const };
  return <>
    <AnimatePresence initial={false}>
      {login && <motion.div key={login.sessionId} data-login-security-notice initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={transition} className="shrink-0 overflow-hidden">
        <section data-login-security-card data-liquid-glass className="app-panel-surface mx-3 mb-2 rounded-[20px] px-4 py-3 text-center text-zinc-900 dark:text-zinc-100" aria-labelledby="login-security-title">
          <div className="min-w-0">
            <h2 id="login-security-title" className="text-[13px] font-medium leading-[18px]">{t("Кто-то получил доступ к вашим чатам")}</h2>
            <p className="mt-1 text-[12px] leading-4 text-zinc-500 dark:text-zinc-400">{t("Подтвердите новый вход или закройте доступ.")}</p>
            <p className="mt-1 truncate text-[11px] leading-4 text-zinc-500 dark:text-zinc-400">{device} · {new Date(login.createdAt).toLocaleString(locale === "en" ? "en-US" : "ru-RU", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</p>
          </div>
          <div className="mt-1 flex items-center justify-center gap-8">
            <button type="button" disabled={busy} onClick={() => void review(login, "allow")} style={{ color: "var(--ui-accent-text, #8b5cf6)" }} className="min-h-9 min-w-[84px] rounded-lg bg-transparent px-2 text-[13px] font-medium transition-opacity hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-1 disabled:opacity-40">{t("Это я")}</button>
            <button type="button" disabled={busy} onClick={() => void review(login, "reject")} className="min-h-9 min-w-[84px] rounded-lg bg-transparent px-2 text-[13px] font-medium text-red-600 transition-opacity hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-1 disabled:opacity-40 dark:text-red-400">{t("Это не я")}</button>
          </div>
        </section>
      </motion.div>}
    </AnimatePresence>
    <Dialog.Root open={Boolean(incident)} onOpenChange={open => { if (!open && seconds === 0) setIncident(null); }}>
      <AnimatePresence>{incident && <Dialog.Portal forceMount>
        <Dialog.Overlay asChild forceMount><motion.div className="fixed inset-0 z-[220] bg-black/35" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} /></Dialog.Overlay>
        <Dialog.Content asChild forceMount onEscapeKeyDown={event => { if (seconds) event.preventDefault(); }} onInteractOutside={event => { if (seconds) event.preventDefault(); }}>
          <motion.section data-login-security-incident style={getProfileMenuVisualStyle(true)} className="app-panel-surface fixed inset-x-0 bottom-0 z-[221] rounded-t-[30px] p-6 pb-[max(24px,env(safe-area-inset-bottom))] text-center text-zinc-900 outline-none dark:text-zinc-100 sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[380px] sm:max-w-[calc(100vw-32px)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[30px]" initial={{ opacity: isMobile ? 1 : 0, y: isMobile ? "100%" : 14, scale: isMobile ? 1 : .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: isMobile ? "100%" : 8, scale: isMobile ? 1 : .98 }} transition={transition}>
            <motion.div data-on-color className="mx-auto mb-5 grid size-[88px] shrink-0 place-items-center rounded-full" style={{ backgroundColor: "#fff", color: "#303036" }} initial={{ opacity: 0, scale: .8 }} animate={{ opacity: 1, scale: 1 }} transition={transition}><ShieldCheckIcon size={48} animateOnMount aria-hidden /></motion.div>
            <Dialog.Title className="text-center text-xl font-semibold">{t("Доступ с нового устройства закрыт")}</Dialog.Title>
            <Dialog.Description className="mt-3 text-sm leading-6 text-zinc-500 dark:text-zinc-400">{t("Эта сессия завершена. На 24 часа новые входы, смена пароля и настройки безопасности недоступны на остальных устройствах. Управлять защитой сейчас можно только с этого устройства.")}</Dialog.Description>
            <p className="mt-3 text-xs leading-5 text-zinc-500 dark:text-zinc-400">{t("Ограничение действует до {time}", { time: new Date(incident.until).toLocaleString(locale === "en" ? "en-US" : "ru-RU") })}</p>
            <p className="mt-3 text-sm leading-5">{t("Смените пароль и включите 2FA: Настройки → Приватность и безопасность → Безопасность.")}</p>
            <div className="mt-5 flex h-11 items-center justify-center">
              <AnimatePresence initial={false} mode="wait">
                {seconds > 0
                  ? <motion.span key="countdown" role="timer" data-security-countdown exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .1 }} className="text-base font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">{seconds}</motion.span>
                  : <motion.button key="acknowledge" type="button" initial={{ opacity: 0, y: reduced ? 0 : 4 }} animate={{ opacity: 1, y: 0 }} transition={transition} onClick={() => setIncident(null)} className="h-11 w-full rounded-full bg-black/[.06] text-sm font-semibold hover:bg-black/[.09] dark:bg-white/10 dark:hover:bg-white/[.14]">{t("Понятно")}</motion.button>}
              </AnimatePresence>
            </div>
          </motion.section>
        </Dialog.Content>
      </Dialog.Portal>}</AnimatePresence>
    </Dialog.Root>
  </>;
}
