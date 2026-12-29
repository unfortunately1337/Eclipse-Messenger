"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Dialog } from "radix-ui";
import { Info, ShieldCheck, ShieldQuestion } from "lucide-react";
import { useTranslation } from "@/components/LocaleProvider";
import { readSecretChatVerification } from "@/lib/client/secret-device-keys";
import { getProfileMenuVisualStyle } from "@/lib/client/panel-visual";
import type { SecretProfileProtection } from "@/lib/client/secret-profile-protection";
import { SecretKeyVerification } from "./SecretKeyVerification";

export function SecretMessageProtectionPanel({ ownerId, protection, glass, desktop }: {
  ownerId: string; protection: SecretProfileProtection; glass: boolean; desktop: boolean;
}) {
  const t = useTranslation(), reducedMotion = useReducedMotion();
  const [open, setOpen] = useState(false), [infoOpen, setInfoOpen] = useState(false);
  const [verifiedAt, setVerifiedAt] = useState<number | null>(null);
  const ready = protection.version === 2 && Boolean(protection.ownKey && protection.peerKey);
  useEffect(() => {
    let cancelled = false;
    void readSecretChatVerification(ownerId, protection.chatId).then(value => { if (!cancelled) setVerifiedAt(value); }).catch(() => {});
    return () => { cancelled = true; };
  }, [ownerId, protection.chatId, protection.ownKey, protection.peerKey, open]);
  const Icon = verifiedAt ? ShieldCheck : ShieldQuestion;
  const status = protection.version !== 2 ? "Старая версия · отправка заблокирована" : !ready ? "Ключи устройств ещё не согласованы" : verifiedAt ? "Ключи проверены" : "Ключ ещё не проверен";
  return <>
    <div data-secret-message-protection className="mx-4 mb-3 overflow-hidden rounded-[24px] bg-white/[0.04] p-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.12)]">
      <div className="mx-0.5 flex min-h-[64px] items-center gap-2 rounded-[16px] px-3.5 py-2 transition-colors hover:bg-white/[0.06]">
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger asChild><button type="button" disabled={!ready} className="flex min-w-0 flex-1 items-center gap-3.5 border-0 bg-transparent p-0 text-left disabled:cursor-default">
            <span className="grid h-9 w-9 shrink-0 place-items-center text-zinc-400"><Icon size={21} aria-hidden /></span>
            <span className="min-w-0 flex-1"><span className="block text-[14px] font-medium leading-5 text-[var(--glass-ink,#f3f5fa)]">{t("Защита личных сообщений")}</span>
              <span className="mt-0.5 block text-[12px] leading-[18px] text-zinc-400">{t(status)}</span></span>
          </button></Dialog.Trigger>
          <SecretKeyVerification open={open} onClose={() => setOpen(false)} ownerId={ownerId} chatId={protection.chatId} ownKey={protection.ownKey} peerKey={protection.peerKey} transparentVisual={glass} />
        </Dialog.Root>
        <Dialog.Root open={infoOpen} onOpenChange={setInfoOpen}>
          <Dialog.Trigger asChild><button type="button" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-zinc-400 transition-colors hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current" aria-label={t("О защите личных сообщений")}><Info size={20} aria-hidden /></button></Dialog.Trigger>
          <AnimatePresence>{infoOpen && <Dialog.Portal forceMount>
            <Dialog.Overlay forceMount asChild><motion.div className="fixed inset-0 z-[470] bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reducedMotion ? 0 : 0.16 }} /></Dialog.Overlay>
            <Dialog.Content forceMount asChild><motion.section data-secret-protection-info
              className="fixed bottom-0 left-0 right-0 z-[471] mx-auto max-h-[85dvh] w-full overflow-y-auto rounded-t-[28px] p-6 pb-[max(24px,env(safe-area-inset-bottom))] text-[var(--glass-ink,#f3f5fa)] shadow-2xl outline-none md:bottom-auto md:top-1/2 md:max-w-[420px] md:rounded-[28px]"
              style={getProfileMenuVisualStyle(glass)}
              initial={reducedMotion ? false : desktop ? { opacity: 0, y: "-46%", scale: 0.97 } : { y: "100%" }}
              animate={desktop ? { opacity: 1, y: "-50%", scale: 1 } : { y: 0 }}
              exit={desktop ? { opacity: 0, y: "-46%", scale: 0.97 } : { y: "100%" }} transition={{ duration: reducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}>
              <div className="mx-auto -mt-3 mb-5 h-1 w-9 rounded-full bg-current/20 md:hidden" aria-hidden />
              <Dialog.Title className="text-[19px] font-semibold leading-6">{t("Защита секретного чата")}</Dialog.Title>
              <Dialog.Description className="mt-3 text-[13px] leading-[21px] text-zinc-400">{t("Секретный чат использует ключи ваших устройств. Проверка помогает убедиться, что вы общаетесь с нужным человеком.")}</Dialog.Description>
              <div className="mt-5 space-y-4 text-[13px] leading-[21px]">
                <div><h3 className="font-medium">{t("Ключ ещё не проверен")}</h3><p className="mt-1 text-zinc-400">{t("Шифрование включено, но код защиты ещё не сравнивали с собеседником.")}</p></div>
                <div><h3 className="font-medium">{t("Ключи проверены")}</h3><p className="mt-1 text-zinc-400">{t("Вы сравнили код по другому доверенному каналу и подтвердили совпадение на этом устройстве.")}</p></div>
                <div><h3 className="font-medium">{t("Если ключ изменится")}</h3><p className="mt-1 text-zinc-400">{t("Отправка будет заблокирована. Сначала выясните причину изменения, затем создайте новый секретный чат и сравните код заново.")}</p></div>
                <p className="text-zinc-400">{t("Нажмите на блок защиты, чтобы открыть код. Сравните его лично или по другому доверенному каналу.")}</p>
              </div>
            </motion.section></Dialog.Content>
          </Dialog.Portal>}</AnimatePresence>
        </Dialog.Root>
      </div>
    </div>
  </>;
}
