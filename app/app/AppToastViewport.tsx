"use client";
import { useTranslation } from "@/components/LocaleProvider";


import { useEffect, useRef, useState } from "react";
import { AnimatedToastIcon } from "@/components/AnimatedToastIcon";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ToastMotionFrame } from "@/components/ToastMotionFrame";
import { APP_TOAST_DISMISS_EVENT, APP_TOAST_EVENT, showAppToast, type AppToastPayload } from "@/lib/client/app-toast";
import { cn } from "@/lib/utils";
import { createNetworkMonitor, NETWORK_CHECK_EVENT } from "@/lib/client/network-monitor";
import { toastVisualStyle } from "@/lib/client/panel-visual";

type ToastItem = AppToastPayload & { id: string; createdAt: number };

function ToastCountdownRing({ durationMs, createdAt }: { durationMs: number; createdAt: number }) {
  const reducedMotion = useReducedMotion();
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(1, Math.ceil((createdAt + durationMs - Date.now()) / 1000)),
  );

  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    const scheduleTick = () => {
      const remaining = createdAt + durationMs - Date.now();
      const nextSeconds = Math.max(1, Math.ceil(remaining / 1000));
      setSecondsLeft(nextSeconds);
      if (remaining <= 0 || nextSeconds <= 1 || cancelled) return;
      const delay = Math.max(100, remaining - (nextSeconds - 1) * 1000);
      timer = window.setTimeout(scheduleTick, delay);
    };
    scheduleTick();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [createdAt, durationMs]);

  return (
    <motion.span
      data-toast-countdown={secondsLeft}
      aria-hidden="true"
      initial={reducedMotion ? false : { opacity: 0.4, scale: 0.86 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="relative inline-flex h-[24px] w-[24px] shrink-0 items-center justify-center text-current"
    >
      <svg className="absolute inset-0 h-full w-full -rotate-90 overflow-visible" viewBox="0 0 24 24">
        <motion.circle
          cx="12"
          cy="12"
          r="10"
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.94}
          strokeWidth="1.9"
          strokeLinecap="round"
          initial={{ pathLength: reducedMotion ? 0 : 1 }}
          animate={{ pathLength: 0 }}
          transition={{ duration: reducedMotion ? 0 : durationMs / 1000, ease: "linear" }}
        />
      </svg>
      <span className="relative grid h-4 w-4 place-items-center overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={secondsLeft}
            initial={reducedMotion ? false : { opacity: 0, y: -5, scale: 0.85 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: 5, scale: 0.85 }}
            transition={{ duration: reducedMotion ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="text-[11px] font-semibold leading-none tabular-nums"
          >
            {secondsLeft}
          </motion.span>
        </AnimatePresence>
      </span>
    </motion.span>
  );
}

export default function AppToastViewport() {
  const t = useTranslation();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Record<string, number>>({});
  const recentRef = useRef(new Map<string, number>());

  const removeToastById = (id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
    if (timersRef.current[id]) {
      window.clearTimeout(timersRef.current[id]);
      delete timersRef.current[id];
    }
  };

  useEffect(() => {
    const onToast = (event: Event) => {
      const custom = event as CustomEvent<AppToastPayload>;
      const detail = custom.detail;
      if (!detail?.title) return;
      const hasCountdown = typeof detail.countdownMs === "number" && detail.countdownMs > 0;
      const now = Date.now();
      if (!hasCountdown) {
        const signature = JSON.stringify([detail.type ?? "info", detail.title, detail.description]);
        for (const [key, expiry] of recentRef.current) if (expiry <= now) recentRef.current.delete(key);
        if (recentRef.current.has(signature)) return;
        recentRef.current.set(signature, now + (detail.durationMs ?? 3200));
      }

      const titleLower = detail.title.toLowerCase();
      if (
        (titleLower.includes("http") && titleLower.includes("200")) ||
        (titleLower.includes("200") && titleLower.includes("ошибка"))
      ) {
        return;
      }

      const id = detail.id ?? crypto.randomUUID();
      if (timersRef.current[id]) {
        window.clearTimeout(timersRef.current[id]);
        delete timersRef.current[id];
      }
      const durationMs = detail.durationMs ?? (hasCountdown ? detail.countdownMs! : 3200);
      const toast: ToastItem = {
        id,
        type: detail.type ?? "info",
        icon: detail.icon,
        title: detail.title,
        description: detail.description,
        durationMs,
        countdownMs: hasCountdown ? detail.countdownMs : undefined,
        actions: detail.actions,
        createdAt: now,
      };

      setToasts((prev) => [...prev.filter((item) => item.id !== id), toast].slice(-4));

      const timer = window.setTimeout(() => {
        removeToastById(id);
      }, durationMs);
      timersRef.current[id] = timer;
    };

    const onDismiss = (event: Event) => {
      const custom = event as CustomEvent<{ id?: string }>;
      const id = custom.detail?.id;
      if (!id) return;
      removeToastById(id);
    };

    window.addEventListener(APP_TOAST_EVENT, onToast as EventListener);
    window.addEventListener(APP_TOAST_DISMISS_EVENT, onDismiss as EventListener);
    return () => {
      window.removeEventListener(APP_TOAST_EVENT, onToast as EventListener);
      window.removeEventListener(APP_TOAST_DISMISS_EVENT, onDismiss as EventListener);
      Object.values(timersRef.current).forEach((timer) => window.clearTimeout(timer));
      timersRef.current = {};
    };
  }, []);

  useEffect(() => {
    let controller: AbortController | null = null;
    const monitor = createNetworkMonitor(async () => {
      controller = new AbortController();
      const timer = window.setTimeout(() => controller?.abort(), 3000);
      try {
        await fetch(`/api/connection-health?t=${Date.now()}`, { cache: "no-store", credentials: "omit", signal: controller.signal });
        return true;
      } finally { clearTimeout(timer); controller = null; }
    }, offline => {
      showAppToast(offline ? {
        type: "error", title: t("Нестабильное соединение с интернетом"),
        description: t("Проверьте подключение к интернету."), icon: "globe-x", durationMs: 4000,
      } : {
        type: "success", title: t("Соединение восстановлено"),
        description: t("Вы снова онлайн."), icon: "globe", durationMs: 3000,
      });
    }, () => !document.hidden);
    const check = () => { void monitor.verify(); };
    window.addEventListener("offline", check);
    window.addEventListener("online", check);
    window.addEventListener("focus", check);
    window.addEventListener(NETWORK_CHECK_EVENT, check);
    document.addEventListener("visibilitychange", check);
    check();
    return () => {
      monitor.stop(); controller?.abort();
      window.removeEventListener("offline", check);
      window.removeEventListener("online", check);
      window.removeEventListener("focus", check);
      window.removeEventListener(NETWORK_CHECK_EVENT, check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [t]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+64px)] z-[9999] flex flex-col items-center justify-center px-3 md:bottom-20">
      <div className="relative flex w-full max-w-[420px] items-center justify-center min-h-[48px]">
        <AnimatePresence mode="popLayout" initial={false}>
          {toasts.slice(-3).map((toast, index, arr) => {
            const offsetFromFront = arr.length - 1 - index; // 0 = front (newest), 1 = behind, 2 = deepest
            const yOffset = offsetFromFront * -9;
            const scale = 1 - offsetFromFront * 0.055;
            const opacity = offsetFromFront === 0 ? 1 : offsetFromFront === 1 ? 0.72 : 0.44;
            const zIndex = 30 - offsetFromFront * 10;
            const isFront = offsetFromFront === 0;

            return (
              <ToastMotionFrame
                key={toast.id}
                layout
                initial={{ opacity: 0, y: 20, scale: 0.94 }}
                animate={{
                  opacity,
                  y: yOffset,
                  scale,
                  zIndex,
                }}
                exit={{
                  opacity: 0,
                  y: 12,
                  scale: 0.9,
                  transition: { duration: 0.16, ease: "easeOut" },
                }}
                transition={{
                  type: "spring",
                  stiffness: 380,
                  damping: 28,
                  mass: 0.8,
                }}
                style={{
                  position: isFront ? "relative" : "absolute",
                  zIndex,
                }}
                className={cn(
                  "w-full max-w-[420px] origin-bottom",
                  isFront ? "pointer-events-auto" : "pointer-events-none"
                )}
              >
                {revealed => <div
                  data-app-toast
                  style={toastVisualStyle}
                  className="relative mx-auto flex w-full items-center gap-3 rounded-full border border-solid px-4 py-2.5 text-white select-none"
                >
                  {/* Clean Icon or refined circular countdown */}
                  <div className="flex shrink-0 items-center justify-center text-zinc-300">
                    {toast.countdownMs ? (
                      <span className="text-white inline-flex">
                        <ToastCountdownRing durationMs={toast.countdownMs} createdAt={toast.createdAt} />
                      </span>
                    ) : (
                      <AnimatedToastIcon icon={toast.icon} type={toast.type} active={isFront && revealed} />
                    )}
                  </div>

                  {/* Message Title & Description */}
                  <div className="min-w-0 flex-1 text-[13.5px] font-medium leading-snug text-white">
                    {toast.description ? `${t(toast.title)}. ${t(toast.description)}` : t(toast.title)}
                  </div>

                  {/* Actions if any */}
                  {toast.actions && toast.actions.length > 0 ? (
                    <div className="flex shrink-0 items-center gap-2">
                      {toast.actions.map((action, actionIdx) => (
                        <button
                          key={`${toast.id}-action-${actionIdx}`}
                          type="button"
                          data-toast-undo={toast.countdownMs ? "" : undefined}
                          className={cn(
                            "shrink-0 cursor-pointer transition-[opacity,transform] active:scale-95",
                            toast.countdownMs
                              ? "border-0 bg-transparent px-1 py-0.5 text-[13.5px] font-semibold text-white outline-none hover:opacity-70 focus-visible:underline"
                              : "rounded-full bg-white/12 px-2.5 py-0.5 text-[12px] font-semibold text-white hover:bg-white/20",
                          )}
                          onClick={() => {
                            action.onClick();
                            if (action.closeOnClick ?? true) {
                              removeToastById(toast.id);
                            }
                          }}
                        >
                          {t(action.label ?? "")}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>}
              </ToastMotionFrame>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}
