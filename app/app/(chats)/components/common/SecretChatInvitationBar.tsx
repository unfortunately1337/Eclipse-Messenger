"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useTranslation } from "@/components/LocaleProvider";
import { showAppToast } from "@/lib/client/app-toast";

export function SecretChatInvitationBar({ onAccept, onDecline, busy = false, style, expiresAt, onExpired }: {
  onAccept: () => Promise<void>;
  onDecline: () => Promise<void>;
  busy?: boolean;
  style?: CSSProperties;
  expiresAt?: string | null;
  onExpired?: () => void;
}) {
  const t = useTranslation();
  const reduced = useReducedMotion();
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const expireCallback = useRef(onExpired);
  useEffect(() => { expireCallback.current = onExpired; }, [onExpired]);
  useEffect(() => {
    if (!expiresAt) return;
    const deadline = Date.parse(expiresAt);
    if (!Number.isFinite(deadline)) return;
    let timer: ReturnType<typeof setTimeout>, expired = false;
    const check = () => {
      clearTimeout(timer);
      if (expired) return;
      const remaining = deadline - Date.now();
      if (remaining <= 0) { expired = true; expireCallback.current?.(); }
      else timer = setTimeout(check, Math.min(remaining, 60_000));
    };
    check(); document.addEventListener("visibilitychange", check);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", check); };
  }, [expiresAt]);
  const disabled = busy || pending;
  async function act(action: () => Promise<void>) {
    if (busy || inFlight.current) return;
    inFlight.current = true; setPending(true);
    try { await action(); }
    catch (error) { showAppToast({ type: "error", title: error instanceof Error ? error.message : t("Не удалось выполнить действие") }); }
    finally { inFlight.current = false; setPending(false); }
  }
  return <motion.div data-secret-invitation-bar role="group" aria-label={t("Приглашение в секретный чат")} aria-busy={disabled}
    initial={{ opacity: 0, y: reduced ? 0 : -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduced ? 0 : -4 }}
    transition={{ duration: reduced ? 0 : .2, ease: [.22, 1, .36, 1] }} style={{ ...style, border: 0, borderRadius: 999 }}
    className="relative isolate mx-auto flex h-9 w-full items-center overflow-hidden rounded-full border-0 px-1 outline-none ring-0 md:max-w-[340px]">
    <button type="button" onClick={() => void act(onDecline)} disabled={disabled}
      className="h-full flex-1 rounded-full bg-transparent px-4 text-[13px] font-semibold text-red-500 transition-opacity hover:opacity-75 active:opacity-60 disabled:cursor-default disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-current">{t("Отклонить")}</button>
    <button type="button" onClick={() => void act(onAccept)} disabled={disabled}
      style={{ color: "var(--ui-accent-text,var(--ui-accent-solid,#8052d9))" }}
      className="h-full flex-1 rounded-full bg-transparent px-4 text-[13px] font-semibold transition-opacity hover:opacity-75 active:opacity-60 disabled:cursor-default disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-current">{t("Принять")}</button>
  </motion.div>;
}
