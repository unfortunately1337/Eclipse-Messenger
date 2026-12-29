"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Dialog } from "radix-ui";
import { ShieldCheck, ShieldAlert, ShieldQuestion } from "lucide-react";
import { useTranslation } from "@/components/LocaleProvider";
import { apiRequest } from "@/lib/client/http";
import { resolveE2EIdentity } from "@/lib/client/e2e-identity";
import { getActiveE2EUserId } from "@/lib/client/e2e";
import { confirmPeerKey, directSafetyCode, KeyTrustError, observePeerKey, publicKeyFingerprint, readPeerTrust, subscribePeerTrust, type PeerKeyTrust } from "@/lib/client/peer-key-trust";
import { getProfileMenuVisualStyle } from "@/lib/client/panel-visual";
import { PANEL_TRANSITION, PANEL_EXIT_TRANSITION } from "@/lib/client/panel-motion";

const groups = (value: string) => value.match(/.{1,4}/g)?.join(" ") ?? value;
export function PeerKeyVerification({ ownerId, peerId, link, glass = true, open: controlledOpen, onOpenChange, onCloseAutoFocus, showPanel = true }: { ownerId: string; peerId: string; link: string; glass?: boolean; open?: boolean; onOpenChange?: (open: boolean) => void; onCloseAutoFocus?: () => void; showPanel?: boolean }) {
  const t = useTranslation();
  const reducedMotion = useReducedMotion();
  const [localOpen, setLocalOpen] = useState(false), [record, setRecord] = useState<PeerKeyTrust | null>(null);
  const open = controlledOpen ?? localOpen, setOpen = onOpenChange ?? setLocalOpen;
  const [comparison, setComparison] = useState<{ publicKey: string; fingerprint: string; ownPublicKey: string; code: string } | null>(null);
  const [acceptRisk, setAcceptRisk] = useState(false);
  const [error, setError] = useState(""), [busy, setBusy] = useState(controlledOpen === true);
  const changeOpen = (value: boolean) => {
    if (value) { setComparison(null); setAcceptRisk(false); setError(""); setBusy(true); }
    setOpen(value);
  };
  const refresh = useCallback(async () => {
    const value = await readPeerTrust(ownerId, peerId);
    if (getActiveE2EUserId() === ownerId) setRecord(value);
  }, [ownerId, peerId]);
  useEffect(() => {
    let cancelled = false;
    const update = () => { if (!cancelled) void refresh().catch(() => {}); };
    update(); const unsubscribe = subscribePeerTrust(update);
    return () => { cancelled = true; unsubscribe(); };
  }, [refresh]);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      setComparison(null); setAcceptRisk(false); setError(""); setBusy(true);
      const key = await apiRequest<{ userId: string | null; publicKey: string | null }>(`/api/settings/e2e-key/${encodeURIComponent(link)}`, { cache: "no-store" });
      if (!key.publicKey || key.userId !== peerId) throw new Error(t("Не удалось подтвердить аккаунт владельца ключа"));
      const own = await resolveE2EIdentity();
      const candidate = await publicKeyFingerprint(key.publicKey);
      const code = await directSafetyCode(ownerId, own.publicKeyBase64, peerId, key.publicKey);
      try { await observePeerKey(ownerId, peerId, key.publicKey, link); }
      catch (failure) {
        if (!(failure instanceof KeyTrustError) || !["recovery", "identity"].includes(failure.code)) throw failure;
        if (!cancelled) setError(t(failure.message));
      }
      if (cancelled || getActiveE2EUserId() !== ownerId) return;
      setComparison({ ...candidate, ownPublicKey: own.publicKeyBase64, code });
      await refresh();
    })().catch(failure => { if (!cancelled) setError(failure instanceof Error ? t(failure.message) : t("Ошибка проверки ключа")); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [open, ownerId, peerId, link, refresh, t]);
  const confirm = async (verified: boolean) => {
    if (!comparison || busy) return;
    setBusy(true); setError("");
    try {
      await confirmPeerKey({ ownerId, peerId, link, publicKey: comparison.publicKey, expectedTrustedFingerprint: record?.fingerprint ?? null,
        expectedPendingFingerprint: record?.pending?.fingerprint ?? null,
        verification: verified ? { ownPublicKey: comparison.ownPublicKey, comparedCode: comparison.code } : undefined });
      await refresh(); setOpen(false);
    } catch (failure) { setError(failure instanceof Error ? t(failure.message) : t("Ошибка проверки ключа")); }
    finally { setBusy(false); }
  };
  const status = record?.pending ? "Ключ изменился · отправка заблокирована" : record?.verifiedAt ? "Ключ проверен" : "Ключ ещё не проверен";
  const Icon = record?.pending ? ShieldAlert : record?.verifiedAt ? ShieldCheck : ShieldQuestion;
  return <Dialog.Root open={open} onOpenChange={changeOpen}>
    {showPanel && <Dialog.Trigger asChild><button type="button" className="mx-4 mb-3 flex w-[calc(100%_-_2rem)] items-center gap-3 rounded-2xl bg-black/[0.04] px-4 py-3 text-left text-[13px] text-[var(--glass-ink,#f3f5fa)] dark:bg-white/[0.04]">
      <Icon size={20} className={record?.pending ? "text-red-500" : "text-[var(--ui-accent-solid)]"} />
      <span><span className="block font-medium">{t("Защита личных сообщений")}</span><span className="block text-[12px] opacity-70">{t(status)}</span></span>
    </button></Dialog.Trigger>}
    <AnimatePresence>{open && <Dialog.Portal forceMount>
      <Dialog.Overlay forceMount asChild><motion.div className="fixed inset-0 z-[470] bg-black/40"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        transition={{ duration: reducedMotion ? 0 : 0.15 }} /></Dialog.Overlay>
      <div className="pointer-events-none fixed inset-0 z-[471] flex items-center justify-center p-4">
      <Dialog.Content forceMount asChild onCloseAutoFocus={event => { if (onCloseAutoFocus) { event.preventDefault(); onCloseAutoFocus(); } }}>
      <motion.section data-peer-key-verification className="pointer-events-auto max-h-[85dvh] w-full max-w-[420px] overflow-y-auto rounded-3xl p-5 text-[var(--glass-ink,#f3f5fa)] shadow-xl outline-none" style={getProfileMenuVisualStyle(glass)}
        initial={{ opacity: 0, y: reducedMotion ? 0 : 10, scale: reducedMotion ? 1 : 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1, transition: { ...PANEL_TRANSITION, duration: reducedMotion ? 0 : 0.2 } }}
        exit={{ opacity: 0, y: reducedMotion ? 0 : 5, scale: reducedMotion ? 1 : 0.99, transition: { ...PANEL_EXIT_TRANSITION, duration: reducedMotion ? 0 : PANEL_EXIT_TRANSITION.duration } }}>
        <Dialog.Title className="text-[17px] font-semibold">{t("Проверка ключа")}</Dialog.Title>
        <Dialog.Description className="mt-2 text-[13px] leading-5 opacity-75">{t("Сравните код с собеседником лично или по другому доверенному каналу. Первое получение ключа с сервера не подтверждает личность.")}</Dialog.Description>
        {record?.pending && <p role="alert" className="mt-3 text-[13px] text-red-500">{t("Ключ изменился. Это может быть восстановление аккаунта или подмена. Отправка остановлена до вашего решения.")}</p>}
        {record && <div className="mt-3 text-[11px] opacity-75"><p>{t("Закреплённый отпечаток")}</p><p className="mt-1 select-all break-words font-mono">{groups(record.fingerprint)}</p></div>}
        {comparison && <>
          <p className="mb-2 mt-4 text-[13px] font-medium">{t("Общий код защиты")}</p>
          <p data-direct-safety-code className="select-all rounded-2xl bg-black/[0.05] p-3 text-center font-mono text-[13px] leading-6 dark:bg-white/[0.05]">{groups(comparison.code)}</p>
          <button type="button" disabled={busy} onClick={() => void confirm(true)} className="mt-3 w-full rounded-2xl bg-[var(--ui-accent-solid)] px-4 py-3 text-[13px] font-medium text-white disabled:opacity-40">{t("Коды совпадают")}</button>
          {record?.pending?.fingerprint === comparison.fingerprint && <div className="mt-4 border-t border-current/10 pt-3 text-[12px]">
            <label className="flex items-start gap-2"><input type="checkbox" checked={acceptRisk} onChange={event => setAcceptRisk(event.target.checked)} />{t("Я принимаю новый ключ без независимой проверки и понимаю риск подмены")}</label>
            <button type="button" disabled={busy || !acceptRisk} onClick={() => void confirm(false)} className="mt-3 w-full rounded-2xl border border-current/20 px-3 py-2 disabled:opacity-40">{t("Принять новый ключ как непроверенный")}</button>
          </div>}
        </>}
        {busy && <p className="mt-3 text-[13px] opacity-70" role="status">{t("Проверяем ключ…")}</p>}
        {error && <p className="mt-3 text-[13px] text-red-500" role="alert">{error}</p>}
      </motion.section>
      </Dialog.Content>
      </div>
    </Dialog.Portal>}</AnimatePresence>
  </Dialog.Root>;
}
