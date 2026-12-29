"use client";
import { PROFILE_ACTION_MENU_GAP, PROFILE_ACTION_TILE_CLASS, profileActionMenuOrigin } from "@/lib/client/profile-action-style";

import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { anchoredMenuMotion } from "@/lib/client/panel-motion";
import { IoEllipsisHorizontal, IoNotifications, IoNotificationsOff, IoSearch } from "react-icons/io5";
import { SlidersHorizontal, LogOut, Trash2 } from "lucide-react";
import { useTranslation } from "@/components/LocaleProvider";
import { getProfileMenuVisualStyle } from "@/lib/client/panel-visual";
import { PiWaveformBold } from "react-icons/pi";
import { useOpenGroupVideoChat, type GroupVideoChatTarget } from "./GroupVideoChat";

type Props = {
  kind: "group" | "channel"; muted: boolean; glass: boolean; canManage: boolean;
  danger: "delete" | "leave" | null;
  onToggleSound: () => void; onManage: () => void; onSearch?: () => void;
  onDanger: () => void;
  videoChatTarget?: GroupVideoChatTarget;
};

export default function CommunityProfileActions(props: Props) {
  const t = useTranslation(), reduced = useReducedMotion();
  const openVideoChat = useOpenGroupVideoChat();
  const [moreOrigin, setMoreOrigin] = useState<string | null>(null);
  const moreOpen = moreOrigin !== null;
  const root = useRef<HTMLDivElement>(null), menuId = useId();
  useEffect(() => {
    if (!moreOpen) return;
    const dismiss = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setMoreOrigin(null); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); setMoreOrigin(null); root.current?.querySelector<HTMLButtonElement>("[aria-expanded]")?.focus(); } };
    document.addEventListener("pointerdown", dismiss); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", dismiss); document.removeEventListener("keydown", escape); };
  }, [moreOpen]);
  const count = 2 + Number(props.kind === "channel") + Number(props.canManage) + Number(Boolean(props.videoChatTarget));
  const tile = PROFILE_ACTION_TILE_CLASS;
  const label = "max-w-full truncate text-[10.5px] leading-[13px]";
  const item = "flex min-h-11 w-full items-center gap-3 rounded-[16px] px-3 text-left text-[14px] font-medium transition-colors hover:bg-white/[0.08]";
  return <div ref={root} data-profile-actions-glass={String(props.glass)} aria-label={t("Действия профиля")} className={`relative z-20 mt-3 grid gap-2 ${count === 3 ? "mx-auto w-full max-w-[244px]" : ""}`} style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
    {props.videoChatTarget && <button type="button" className={tile} onClick={() => openVideoChat(props.videoChatTarget!)}><span className="profile-action-icon" aria-hidden><PiWaveformBold size={22} aria-hidden /></span><span className={label}>{t("Видеочат")}</span></button>}
    <button type="button" className={tile} onClick={props.onToggleSound} aria-pressed={!props.muted} aria-label={t(props.muted ? "Включить звук уведомлений" : "Выключить звук уведомлений")}>
      <span className="profile-action-icon" aria-hidden><span className="relative block h-[22px] w-[22px]" aria-hidden><AnimatePresence initial={false}><motion.span key={props.muted ? "muted" : "sound"} className="absolute inset-0 grid place-items-center" initial={{ opacity: 0, scale: 0.75 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.75 }} transition={{ duration: reduced ? 0 : 0.18 }}>{props.muted ? <IoNotificationsOff size={22} /> : <IoNotifications size={22} />}</motion.span></AnimatePresence></span></span>
      <span className={label}>{t("Звук")}</span>
    </button>
    {props.kind === "channel" && <button type="button" className={tile} onClick={props.onSearch}><span className="profile-action-icon" aria-hidden><IoSearch size={22} aria-hidden /></span><span className={label}>{t("Поиск")}</span></button>}
    {props.canManage && <button type="button" className={tile} onClick={props.onManage}><span className="profile-action-icon" aria-hidden><SlidersHorizontal size={22} aria-hidden /></span><span className={label}>{t("Управление")}</span></button>}
    <button type="button" className={tile} onClick={event => {
        setMoreOrigin(moreOpen || !root.current ? null : profileActionMenuOrigin(event.currentTarget, root.current));
      }} aria-expanded={moreOpen} aria-controls={menuId}><span className="profile-action-icon" aria-hidden><IoEllipsisHorizontal size={22} aria-hidden /></span><span className={label}>{t("Ещё")}</span></button>
    <AnimatePresence>{moreOrigin !== null && <motion.div id={menuId} data-profile-action-menu role="menu" aria-label={t("Ещё")} className="absolute right-0 z-50 w-[220px] max-w-full rounded-[22px] p-1.5 text-zinc-100" style={{ ...getProfileMenuVisualStyle(props.glass), top: `calc(100% + ${PROFILE_ACTION_MENU_GAP}px)`, transformOrigin: moreOrigin }} {...anchoredMenuMotion(reduced, "right")}>
      {props.danger && <button type="button" role="menuitem" className={`${item} text-red-400`} onClick={() => { setMoreOrigin(null); props.onDanger(); }}>{props.danger === "delete" ? <Trash2 size={18} className="shrink-0" /> : <LogOut size={18} className="shrink-0" />}{t(props.kind === "group" ? props.danger === "delete" ? "Удалить группу" : "Покинуть группу" : props.danger === "delete" ? "Удалить канал" : "Покинуть канал")}</button>}
    </motion.div>}</AnimatePresence>
  </div>;
}
