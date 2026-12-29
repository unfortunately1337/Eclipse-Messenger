"use client";

import { useEffect, useRef } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { MdEdit } from "react-icons/md";
import { useTranslation } from "@/components/LocaleProvider";
import { X } from "lucide-react";

type CollapsingProfileTitleProps = {
  title: string;
  status: string;
  label: string;
  onEditSelf?: () => void;
  background?: string;
  mediaSummary?: string;
};

export function CollapsingProfileTitle({ title, status, label, background, mediaSummary, onEditSelf }: CollapsingProfileTitleProps) {
  const t = useTranslation();
  const anchor = useRef<HTMLDivElement>(null);
  const scroll = useMotionValue(0);
  const reducedMotion = useReducedMotion();
  const target = useTransform(scroll, [120, 205], [0, 1]);
  const smooth = useSpring(target, { stiffness: 440, damping: 42, mass: 0.7 });
  const progress = reducedMotion ? target : smooth;
  const titleOpacity = useTransform(progress, [0, 0.15, 0.85, 1], [0, 0, 1, 1]);
  const titleY = useTransform(progress, [0, 1], [36, 0]);
  const titleScale = useTransform(progress, [0, 1], [1.13, 1]);
  const labelOpacity = useTransform(progress, [0, 0.4], [1, 0]);
  const labelY = useTransform(progress, [0, 1], [0, -8]);
  const statusOpacity = useTransform(progress, [0.45, 1], [0, 1]);

  useEffect(() => {
    const scroller = anchor.current?.closest("[data-profile-surface]")?.querySelector<HTMLElement>("[data-profile-scroll]");
    if (!scroller) return;
    const sync = () => scroll.set(scroller.scrollTop);
    sync();
    scroller.addEventListener("scroll", sync, { passive: true });
    return () => scroller.removeEventListener("scroll", sync);
  }, [scroll]);

  return (
    <>
      <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10" style={{ opacity: progress, backgroundColor: background || "var(--material-panel-solid,#1c1c1e)" }} />
      <motion.div ref={anchor} className="min-w-0 flex-1" style={{ opacity: labelOpacity, y: reducedMotion ? 0 : labelY }} aria-hidden="true">
        <span className={onEditSelf ? "block truncate text-[20px] font-bold leading-none drop-shadow-sm" : "block truncate text-[17px] font-semibold leading-tight"}>{label}</span>
      </motion.div>
      {onEditSelf && (
        <button type="button" data-own-profile-edit onClick={onEditSelf} aria-label={t("Редактировать профиль")}
          className="grid size-10 shrink-0 translate-x-1.5 place-items-center rounded-full transition-colors hover:bg-white/10 cursor-pointer">
          <MdEdit size={22} />
        </button>
      )}
      <div className="pointer-events-none absolute inset-y-0 left-16 right-16 flex items-center justify-center overflow-hidden" data-collapsing-profile-title>
        <motion.div className="flex w-full min-w-0 flex-col items-center text-center" style={{ opacity: titleOpacity, y: reducedMotion ? 0 : titleY, scale: reducedMotion ? 1 : titleScale }}>
          <h2 className="max-w-full truncate text-[17px] font-semibold leading-tight">{title}</h2>
          <motion.span className="mt-0.5 block max-w-full truncate text-[12px] leading-tight" style={{ opacity: statusOpacity, color: "var(--profile-header-secondary,var(--ui-secondary-ink,#a1a1aa))" }}>{status}</motion.span>
          {mediaSummary && <motion.span data-profile-media-summary className="block max-w-full truncate text-[10px] leading-tight"
            style={{ opacity: statusOpacity, color: "var(--profile-header-secondary,var(--ui-secondary-ink,#a1a1aa))" }}>{mediaSummary}</motion.span>}
        </motion.div>
      </div>
    </>
  );
}

export function MobileCommunityProfileHeader({ onClose, closeLabel, ...title }: CollapsingProfileTitleProps & {
  onClose: () => void;
  closeLabel: string;
}) {
  return <div data-profile-header className="relative isolate z-20 flex h-14 shrink-0 items-center gap-3 px-4">
    <button type="button" onClick={onClose} aria-label={closeLabel}
      className="grid size-10 shrink-0 place-items-center rounded-full text-zinc-300 transition-colors hover:bg-white/8 hover:text-white">
      <X size={22} />
    </button>
    <CollapsingProfileTitle {...title} />
  </div>;
}
