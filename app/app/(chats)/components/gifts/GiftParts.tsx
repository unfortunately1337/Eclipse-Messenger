"use client";

import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { useReducedMotion } from "framer-motion";
import { watchGiftMotion } from "@/lib/client/gift-motion";
import { Dialog } from "radix-ui";
import { ArrowLeft, X } from "lucide-react";
import { useTranslation } from "@/components/LocaleProvider";
import { giftIssueLimit, type Gift } from "@/lib/gifts";
import { buildGiftUpgradeBackdropStyle } from "@/lib/gift-upgrade-palettes";
import { GiftArt } from "./GiftArt";
import styles from "./GiftDialog.module.css";

export function GiftHeader({ title, back, busy, hideTitle, hideClose, closeLeft, action }: {
  action?: ReactNode; title: string; back?: () => void; busy?: boolean; hideTitle?: boolean; hideClose?: boolean; closeLeft?: boolean;
}) {
  const t = useTranslation();
  return (
    <header className={styles.header} data-compact={hideTitle && hideClose && !back || undefined}>
      {back ? (
        <button type="button" disabled={busy} onClick={back} aria-label={t("Назад")}>
          <ArrowLeft size={21} />
        </button>
      ) : closeLeft && !hideClose ? (
        <Dialog.Close asChild>
          <button type="button" className={`${styles.closeGlass} ${styles.closeLeft}`} data-liquid-glass disabled={busy} aria-label={t("Закрыть")}><X size={20} /></button>
        </Dialog.Close>
      ) : hideClose && !hideTitle ? (
        <Dialog.Close disabled={busy} aria-label={t("Назад")}><ArrowLeft size={21} /></Dialog.Close>
      ) : <span />}
      <Dialog.Title className={hideTitle ? "sr-only" : styles.heading}>{title}</Dialog.Title>
      {action}
      {!hideClose && !closeLeft && <Dialog.Close asChild>
        <button type="button" className={styles.closeGlass} data-liquid-glass disabled={busy} aria-label={t("Закрыть")}><X size={20} /></button>
      </Dialog.Close>}
    </header>
  );
}

export function GiftSparkles() {
  return <div className={styles.sparkles} aria-hidden="true">
    <i /><i /><i /><i /><i /><i /><i /><i />
  </div>;
}

export function GiftHero({ gift, upgradedVariant }: { gift: Gift; upgradedVariant?: string | null }) {
  return (
    <div className={styles.hero}>
      <GiftSparkles />
      <div className={styles.bigArt}><GiftArt gift={gift} upgradedVariant={upgradedVariant} /></div>
    </div>
  );
}

export function GiftGridTile({ gift, label, onSelect, idleMotion = false, serialNumber, upgradedNumber, upgradedVariant, backdropSeed, soldOut, removing, children, itemIndex }: {
  serialNumber?: number; upgradedNumber?: number | null; upgradedVariant?: string | null; backdropSeed?: string; soldOut?: boolean; removing?: boolean;
  gift: Gift; label: string; onSelect: () => void; itemIndex?: number; idleMotion?: boolean; children?: ReactNode;
}) {
  const t = useTranslation();
  const badge = "unique" in gift && gift.unique ? serialNumber ? "number" : soldOut ? "sold" : "unique" : undefined;
  const ribbon = badge === "number" && serialNumber !== undefined
    ? upgradedVariant ? `#${upgradedNumber ?? serialNumber}` : t("{0} из {1}", { 0: 1, 1: giftIssueLimit(gift) })
    : badge === "sold" ? t("распродано") : badge ? t("уникальный") : null;
  const backdrop = useMemo(
    () => upgradedVariant ? buildGiftUpgradeBackdropStyle(gift.kind, upgradedVariant, backdropSeed) : null,
    [gift.kind, upgradedVariant, backdropSeed],
  );
  const art = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (idleMotion && !reduced && art.current) return watchGiftMotion(art.current);
  }, [idleMotion, reduced]);
  return (
    <button
      type="button" className={styles.tile} aria-label={ribbon ? ribbon + ", " + label : label} data-unique-gift={badge} data-upgraded-gift={backdrop ? "true" : undefined} data-gift-removing={removing || undefined} disabled={soldOut || removing} data-gift-index={itemIndex} data-grid-index={itemIndex}
      style={backdrop ? ({ "--gift-ribbon": backdrop.ribbon } as CSSProperties) : undefined}
      onClick={onSelect}
    >
      {backdrop && <span className={styles.tileBackdrop} style={backdrop.tile} aria-hidden="true" />}
      <span ref={idleMotion ? art : undefined} className={styles.tileArt} data-profile-gift-art={idleMotion || undefined}><GiftArt gift={gift} upgradedVariant={upgradedVariant} inGrid /></span>
      {ribbon && <span className={styles.ribbon} aria-hidden="true"><span>{ribbon}</span></span>}
      {children}
    </button>
  );
}
