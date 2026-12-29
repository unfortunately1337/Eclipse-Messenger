"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { useTranslation } from "@/components/LocaleProvider";
import { showAppToast } from "@/lib/client/app-toast";
import { requestNotificationPermission } from "@/lib/client/realtime/notifications";
import { registerPushDeviceForUser } from "@/lib/client/realtime/push";

const FIRST_DELAY = 2_000;
const DISPLAY_TIME = 35_000;
const REMINDER_INTERVAL = 8 * 60_000;

function NotificationBell({ animate }: { animate: boolean }) {
  const gold = useId();
  const ring = { duration: 0.74, delay: 0.16, ease: "easeInOut" as const };

  return (
    <svg aria-hidden="true" viewBox="0 0 36 36" width="36" height="36" className="pointer-events-none shrink-0">
      <defs>
        <linearGradient id={gold} x1="0%" y1="0%" x2="85%" y2="100%">
          <stop stopColor="#fff0aa" />
          <stop offset=".52" stopColor="#ffc857" />
          <stop offset="1" stopColor="#e58a24" />
        </linearGradient>
      </defs>
      {animate && <motion.path d="M7 10a8 8 0 0 0-3 5m25-5a8 8 0 0 1 3 5"
        fill="none" stroke="#e7a443" strokeWidth="1.6" strokeLinecap="round"
        initial={{ opacity: 0 }} animate={{ opacity: [0, 0.8, 0.35, 0.65, 0] }} transition={ring} />}
      <motion.g
        style={{ originY: 0.16 }}
        animate={animate ? { rotate: [0, -17, 15, -9, 5, 0] } : undefined}
        transition={ring}
      >
        <motion.circle cx="18" cy="28" r="3" fill="#ca7924"
          animate={animate ? { x: [0, 2, -2, 1, -0.6, 0] } : undefined} transition={ring} />
        <circle cx="18" cy="7.6" r="2" fill="#e79e36" />
        <path d="M18 8a8 8 0 0 0-8 8v3c0 2.3-1 4.1-2.1 5.4a1.7 1.7 0 0 0 1.3 2.8h17.6a1.7 1.7 0 0 0 1.3-2.8c-1.1-1.3-2.1-3.1-2.1-5.4v-3a8 8 0 0 0-8-8Z" fill={`url(#${gold})`} />
        <path d="M13 16a5 5 0 0 1 4.8-5" fill="none" stroke="#fff5cb" strokeOpacity=".86" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M9.7 25.6h16.6" fill="none" stroke="#955014" strokeOpacity=".22" strokeWidth="1" strokeLinecap="round" />
      </motion.g>
    </svg>
  );
}

function getNotificationPermission(): NotificationPermission | "unsupported" {
  if (!window.isSecureContext || typeof Notification === "undefined"
    || typeof Notification.requestPermission !== "function") return "unsupported";
  return Notification.permission;
}

export function NotificationPermissionNotice({ userId, listVisible }: { userId: string; listVisible: boolean }) {
  const t = useTranslation();
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const nextReminder = useRef(0);
  const key = `eclipse:notifications:reminder:${userId}`;
  const dismiss = useCallback(() => {
    nextReminder.current = Date.now() + REMINDER_INTERVAL;
    try { localStorage.setItem(key, String(nextReminder.current)); } catch { /* Keep the in-memory schedule. */ }
    setVisible(false);
  }, [key]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let permission: PermissionStatus | undefined;
    let disposed = false;
    const sync = () => {
      clearTimeout(timer);
      if (!listVisible || document.visibilityState === "hidden") return;
      if (getNotificationPermission() !== "default") {
        setVisible(false);
        return;
      }
      if (requesting) return;
      if (visible) {
        timer = setTimeout(dismiss, DISPLAY_TIME);
        return;
      }
      let stored = 0;
      try { stored = Number(localStorage.getItem(key)) || 0; } catch { /* Private browsing can block storage. */ }
      const due = Math.max(nextReminder.current, stored);
      timer = setTimeout(() => {
        if (getNotificationPermission() !== "default" || document.visibilityState === "hidden") return;
        setVisible(true);
      }, Math.max(due - Date.now(), FIRST_DELAY));
    };
    sync();
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    if (getNotificationPermission() !== "unsupported") {
      void navigator.permissions?.query({ name: "notifications" }).then(status => {
        if (disposed) return;
        permission = status;
        permission.addEventListener("change", sync);
        sync();
      }).catch(() => { /* Focus events cover browsers without this permission query. */ });
    }
    return () => {
      disposed = true;
      clearTimeout(timer);
      permission?.removeEventListener("change", sync);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [dismiss, key, listVisible, requesting, visible]);

  const enable = async () => {
    if (requesting) return;
    const currentPermission = getNotificationPermission();
    setRequesting(true);
    try {
      // Keep the native request in the original click, before any async work.
      const permission = currentPermission === "default" ? await requestNotificationPermission() : currentPermission;
      if (permission === "granted") {
        if (currentPermission === "granted") {
          showAppToast({ type: "info", title: t("Уведомления уже разрешены") });
        }
        void registerPushDeviceForUser(userId).catch(error => console.warn("Push registration unavailable", error));
        dismiss();
      } else if (permission === "denied") {
        showAppToast({
          type: "info",
          title: t("Уведомления заблокированы"),
          description: t("Откройте разрешения сайта рядом с адресом в браузере и разрешите уведомления."),
        });
      } else {
        showAppToast({
          type: "info",
          title: t("Уведомления не включены"),
          description: permission === "unsupported"
            ? t("Откройте Eclipse в обычной вкладке браузера или через установленное приложение.")
            : t("Проверьте значок уведомлений в адресной строке браузера."),
        });
      }
    } catch (error) {
      console.warn("Notification permission unavailable", error);
      showAppToast({
        type: "info",
        title: t("Уведомления не включены"),
        description: t("Откройте разрешения сайта рядом с адресом в браузере и разрешите уведомления."),
      });
    } finally {
      setRequesting(false);
    }
  };

  return <AnimatePresence initial={false}>
    {visible && <motion.div
      data-notification-permission-notice
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="shrink-0 overflow-hidden"
    >
      <div className="mx-3 mb-1.5 flex items-center rounded-[18px] bg-[var(--ui-card,#252527)]">
        <button type="button" onClick={() => void enable()} disabled={requesting}
          className="flex min-h-[60px] min-w-0 flex-1 cursor-pointer items-center gap-1 rounded-[18px] py-1.5 pl-2 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] disabled:cursor-default">
          <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center">
            <NotificationBell animate={!reduced} />
          </span>
          <span className="grid min-w-0 gap-0.5">
            <span className="block text-[14px] font-semibold leading-[18px] text-zinc-100">{t("Не пропустите уведомления")}</span>
            <span className="text-[12px] font-medium leading-4 text-zinc-400">{t("Включить для сообщений и звонков")}</span>
          </span>
        </button>
        <button type="button" aria-label={t("Скрыть напоминание")} disabled={requesting} onClick={dismiss}
          className="mr-1 grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-zinc-400 hover:text-zinc-100 focus-visible:outline-2 disabled:cursor-default">
          <X size={14} aria-hidden="true" />
        </button>
      </div>
    </motion.div>}
  </AnimatePresence>;
}
