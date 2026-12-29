"use client";
import { translate as t } from "@/lib/i18n/translate";
import { useTranslation } from "@/components/LocaleProvider";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { Search } from "lucide-react";
import { MediaAvatar } from "@/components/ui/media";
import { SavedMessagesAvatar } from "./Avatars";
import { getPanelVisualStyle } from "@/lib/client/panel-visual";
import { PANEL_TRANSITION } from "@/lib/client/panel-motion";
export type ForwardRecipient = { isBot?: boolean; id: string; link: string; name: string; avatarUrl?: string | null; chatType: "saved" | "direct" | "group" | "channel" };
export function ForwardRecipientPicker({ desktop, recipients, onClose, onSelect, transparentVisual, title = "Переслать" }: { desktop: boolean; transparentVisual: boolean; title?: string; recipients: ForwardRecipient[]; onClose: () => void; onSelect: (recipient: ForwardRecipient) => void }) {
  const t = useTranslation();
  const [query, setQuery] = useState("");
  const [thumb, setThumb] = useState<{ top: number; height: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => { const handler = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; window.addEventListener("keydown", handler); return () => window.removeEventListener("keydown", handler); }, [onClose]);
  const normalized = query.trim().toLocaleLowerCase();
  const filtered = recipients.filter(r => `${r.name} ${r.link}`.toLocaleLowerCase().includes(normalized));
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const sync = () => {
      const { scrollTop, scrollHeight, clientHeight } = el;
      if (scrollHeight <= clientHeight + 1) { setThumb(null); return; }
      const trackHeight = Math.max(0, clientHeight - 16);
      const height = Math.max(28, (clientHeight / scrollHeight) * trackHeight);
      const maxScroll = scrollHeight - clientHeight;
      const top = 4 + (maxScroll > 0 ? (scrollTop / maxScroll) * (trackHeight - height) : 0);
      setThumb({ top, height });
    };
    sync();
    el.addEventListener("scroll", sync, { passive: true });
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : null;
    observer?.observe(el);
    return () => { el.removeEventListener("scroll", sync); observer?.disconnect(); };
  }, [filtered.length]);
  if (typeof document === "undefined") return null;
  return createPortal(<motion.div className="fixed inset-0 z-[250] flex items-end justify-center bg-black/45 md:items-center md:p-5" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={PANEL_TRANSITION} onClick={onClose}>
    <motion.section role="dialog" aria-modal="true" aria-label={t(title)} data-forward-picker initial={desktop ? {y:16,scale:0.98} : {y:"100%"}} animate={{y:0,scale:1}} exit={desktop ? {y:12,scale:0.98} : {y:"100%"}} transition={PANEL_TRANSITION} onClick={e=>e.stopPropagation()} style={getPanelVisualStyle(transparentVisual)} className="flex h-[min(78dvh,560px)] md:h-[min(70dvh,470px)] w-full flex-col overflow-hidden rounded-t-[28px] border border-transparent text-white md:w-[420px] md:rounded-[28px]">
      <header className="flex shrink-0 items-center px-5 pb-2.5 pt-4"><h2 className="text-[18px] font-semibold leading-tight">{t(title)}</h2></header>
      <div className="relative mx-4 mb-2"><Search size={18} className="absolute left-4 top-3.5 text-zinc-400"/><input autoFocus={desktop} value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Поиск")} aria-label={t("Поиск получателя")} className="h-11 w-full rounded-full border-0 bg-[#141416] pl-11 pr-4 text-sm outline-none"/></div>
      <div className="relative flex min-h-0 flex-1">
        <div ref={listRef} className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain pl-2.5 pr-4 pb-3">{filtered.map(r=><button aria-label={r.name} key={`${r.chatType}:${r.id}`} onClick={()=>onSelect(r)} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-1 text-left hover:bg-white/7 active:bg-white/10">{r.chatType==="saved" ? <SavedMessagesAvatar className="h-10 w-10 shrink-0"/> : <MediaAvatar src={r.avatarUrl ?? undefined} alt={r.name} fallbackText={r.name.slice(0,1)} className="h-10 w-10 shrink-0"/>}<span className="truncate text-[15px] font-medium">{r.chatType === "saved" ? t("Избранное") : r.name}</span></button>)}{!filtered.length&&<p className="p-8 text-center text-sm text-zinc-400">{t("Чаты не найдены")}</p>}</div>
        {thumb && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-1.5 w-[3.5px]"><div data-forward-scroll-thumb className="w-full rounded-full bg-white/25" style={{ transform: `translateY(${thumb.top}px)`, height: thumb.height }} /></div>}
      </div>
    </motion.section>
  </motion.div>, document.body);
}
