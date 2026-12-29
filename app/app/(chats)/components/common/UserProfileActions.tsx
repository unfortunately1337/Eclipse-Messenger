"use client";
import { PROFILE_ACTION_MENU_GAP, PROFILE_ACTION_TILE_CLASS, profileActionMenuOrigin } from "@/lib/client/profile-action-style";

import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { anchoredMenuMotion } from "@/lib/client/panel-motion";
import { IoChatbubble, IoCall, IoEllipsisHorizontal, IoImageOutline, IoLockClosedOutline, IoNotifications, IoNotificationsOff, IoSearch } from "react-icons/io5";
import { useTranslation } from "@/components/LocaleProvider";
import { getProfileMenuVisualStyle } from "@/lib/client/panel-visual";
import { Gift, ShieldQuestion } from "lucide-react";
import { PeerKeyVerification } from "./PeerKeyVerification";

type Props = {
  muted: boolean;
  glass: boolean;
  callDisabled: boolean;
  uploadingWallpaper: boolean;
  hasWallpaper: boolean;
  onCall: () => void;
  onToggleSound: () => void;
  onSearch: () => void;
  onChat?: () => void;
  onWallpaper: () => void;
  onSecretChat: () => void;
  onSendGift?: () => void;
  verification?: { ownerId: string; peerId: string; link: string };
};

export default function UserProfileActions({ muted, glass, callDisabled, uploadingWallpaper, hasWallpaper, onCall, onToggleSound, onSearch, onChat, onWallpaper, onSecretChat, onSendGift, verification }: Props) {
  const t = useTranslation();
  const reduced = useReducedMotion();
  const [moreOrigin, setMoreOrigin] = useState<string | null>(null);
  const moreOpen = moreOrigin !== null;
  const [verificationOpen, setVerificationOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!moreOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setMoreOrigin(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMoreOrigin(null);
        root.current?.querySelector<HTMLButtonElement>("[aria-expanded]")?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [moreOpen]);

  const tile = PROFILE_ACTION_TILE_CLASS;
  const item = "flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 text-left text-[14px] font-medium text-zinc-100 transition-colors hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-white/50 disabled:opacity-40";

  return (
    <div ref={root} data-profile-actions-glass={String(glass)} className="relative z-20 mx-4 mb-1.5 grid grid-cols-4 gap-2" aria-label={t("Действия профиля")}>
      {onChat && <button type="button" className={tile} onClick={onChat} aria-label={t("Чат")}>
        <span className="profile-action-icon" aria-hidden><IoChatbubble size={22} aria-hidden /></span>
        <span className="max-w-full truncate text-[10.5px] leading-[13px]">{t("Чат")}</span>
      </button>}
      <button type="button" className={tile} disabled={callDisabled} onClick={onCall} aria-label={t("Позвонить")}>
        <span className="profile-action-icon" aria-hidden><IoCall size={22} aria-hidden /></span>
        <span className="max-w-full truncate text-[10.5px] leading-[13px]">{t("Звонок")}</span>
      </button>
      <button type="button" className={tile} onClick={onToggleSound} aria-pressed={!muted} aria-label={t(muted ? "Включить звук уведомлений" : "Выключить звук уведомлений")}>
        <span className="profile-action-icon" aria-hidden><span className="relative block h-[22px] w-[22px] shrink-0" aria-hidden>
          <AnimatePresence initial={false}>
            <motion.span key={muted ? "muted" : "sound"} className="absolute inset-0 grid place-items-center" initial={{ opacity: 0, scale: 0.75, rotate: -12 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} exit={{ opacity: 0, scale: 0.75, rotate: 12 }} transition={{ duration: 0.18 }}>
              {muted ? <IoNotificationsOff size={22} /> : <IoNotifications size={22} />}
            </motion.span>
          </AnimatePresence>
        </span></span>
        <span className="max-w-full truncate text-[10.5px] leading-[13px]">{t("Звук")}</span>
      </button>
      {!onChat && <button type="button" className={tile} onClick={onSearch} aria-label={t("Поиск")}>
        <span className="profile-action-icon" aria-hidden><IoSearch size={22} aria-hidden /></span>
        <span className="max-w-full truncate text-[10.5px] leading-[13px]">{t("Поиск")}</span>
      </button>}
      <button type="button" className={tile} onClick={event => {
        setMoreOrigin(moreOpen || !root.current ? null : profileActionMenuOrigin(event.currentTarget, root.current));
      }} aria-expanded={moreOpen} aria-controls={menuId}>
        <span className="profile-action-icon" aria-hidden><IoEllipsisHorizontal size={22} aria-hidden /></span>
        <span className="max-w-full truncate text-[10.5px] leading-[13px]">{t("Ещё")}</span>
      </button>
      <AnimatePresence>
        {moreOrigin !== null && (
          <motion.div id={menuId} data-profile-action-menu role="menu" aria-label={t("Ещё")} className="absolute right-0 z-50 w-[232px] max-w-full rounded-[22px] p-1.5" style={{ ...getProfileMenuVisualStyle(glass), top: `calc(100% + ${PROFILE_ACTION_MENU_GAP}px)`, transformOrigin: moreOrigin }} {...anchoredMenuMotion(reduced, "right")}>
            {onSendGift && <button type="button" className={item} onClick={() => {
              setMoreOrigin(null);
              root.current?.querySelector<HTMLButtonElement>("[aria-expanded]")?.focus({ preventScroll: true });
              onSendGift();
            }}>
              <Gift size={21} className="shrink-0 text-zinc-400" aria-hidden />
              <span>{t("Отправить подарок")}</span>
            </button>}
            {verification && <button type="button" className={item} onClick={() => { setMoreOrigin(null); setVerificationOpen(true); }}>
              <ShieldQuestion size={21} className="shrink-0 text-zinc-400" aria-hidden /><span>{t("Проверить ключ")}</span>
            </button>}
            <button type="button" className={item} disabled={uploadingWallpaper} onClick={() => { setMoreOrigin(null); onWallpaper(); }}>
              <IoImageOutline size={21} className="shrink-0 text-zinc-400" aria-hidden />
              <span>{t(uploadingWallpaper ? "Загрузка..." : hasWallpaper ? "Убрать обои" : "Поставить обои")}</span>
            </button>
            <button type="button" className={item} onClick={() => { setMoreOrigin(null); onSecretChat(); }}>
              <IoLockClosedOutline size={21} className="shrink-0 text-zinc-400" aria-hidden />
              <span>{t("Начать секретный чат")}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      {verification && <PeerKeyVerification key={`${verification.ownerId}:${verification.peerId}`} {...verification} glass={glass} showPanel={false} open={verificationOpen} onOpenChange={setVerificationOpen}
        onCloseAutoFocus={() => root.current?.querySelector<HTMLButtonElement>("[aria-expanded]")?.focus()} />}
    </div>
  );
}
