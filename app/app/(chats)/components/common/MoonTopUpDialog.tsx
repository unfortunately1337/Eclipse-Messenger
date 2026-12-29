"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { GlassMoon } from "./GlassMoon";
import { useLanguage, useTranslation } from "@/components/LocaleProvider";
import { PANEL_EASE } from "@/lib/client/panel-motion";
import { MOON_PACKAGES, type MoonPackage } from "@/lib/moon-packages";
import { plural } from "@/lib/i18n/translate";
import moonStyles from "./SettingsMoons.module.css";
import styles from "./MoonTopUpDialog.module.css";

export { MOON_PACKAGES, type MoonPackage };

const PRIMARY_PACKAGES = MOON_PACKAGES.filter(pack => !pack.extra);
const EXTRA_PACKAGES = MOON_PACKAGES.filter(pack => pack.extra);
const DEFAULT_PACKAGE_AMOUNT = 250;

const SPARKLES = Array.from({ length: 18 }, (_, i) => {
  const angle = (i * 2.399963) + 0.25;
  const duration = 4.2 + (i % 5) * 0.45;
  const startRadius = 22 + (i % 3) * 4;
  const endRadius = 74 + (i % 4) * 16;
  return {
    sx: Math.round(Math.cos(angle) * startRadius),
    sy: Math.round(Math.sin(angle) * startRadius * 0.66),
    dx: Math.round(Math.cos(angle) * endRadius),
    dy: Math.round(Math.sin(angle) * endRadius * 0.6),
    size: 5 + (i % 3) * 3,
    rot: 18 + (i % 5) * 10,
    delay: -((i / 18) * duration),
    duration,
  };
});

function formatPrice(pack: MoonPackage, isRu: boolean) {
  if (isRu) {
    return `${new Intl.NumberFormat("ru-RU").format(pack.priceRub)} ₽`;
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(pack.priceUsd);
}

function formatMoonCount(amount: number, locale: "ru" | "en") {
  const formatted = new Intl.NumberFormat(locale).format(amount);
  return plural(amount, ["Луна", "Луны", "Лун"], "Moon", locale).replace(/^\d+/, formatted);
}

export function MoonTopUpDialog({ container, open, onOpenChange, onClosed, balance }: {
  container?: HTMLElement | null;
  onClosed: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  balance: number | null;
}) {
  const t = useTranslation();
  const { locale } = useLanguage();
  const isRu = locale === "ru";
  const reduced = useReducedMotion();
  const [selectedAmount, setSelectedAmount] = useState<number>(DEFAULT_PACKAGE_AMOUNT);
  const [showMore, setShowMore] = useState(false);

  const selected = MOON_PACKAGES.find(pack => pack.amount === selectedAmount) ?? MOON_PACKAGES[3];
  const visibleExtras = EXTRA_PACKAGES.filter(pack => showMore || pack.amount === selected.amount);
  const selectedIndex = selected.extra
    ? PRIMARY_PACKAGES.length + visibleExtras.indexOf(selected)
    : PRIMARY_PACKAGES.indexOf(selected);
  const formattedBalance = balance === null ? "—" : new Intl.NumberFormat(locale).format(balance);

  function renderRow(pack: MoonPackage) {
    const active = pack.amount === selected.amount;
    const label = formatMoonCount(pack.amount, locale);
    return (
      <button
        key={pack.amount}
        type="button"
        role="radio"
        aria-checked={active}
        data-moon-package={pack.amount}
        className={styles.row}
        onClick={() => setSelectedAmount(pack.amount)}
      >
        <span className={styles.rowText}>
          <strong className={styles.rowAmount}>{label}</strong>
        </span>
        <span className={styles.packagePrice}>{formatPrice(pack, isRu)}</span>
      </button>
    );
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={container}>
        {!container && <Dialog.Overlay className={styles.overlay} />}
        <Dialog.Content
          className={`${moonStyles.moonPalette} ${styles.window}`}
          data-in-drawer={container ? "" : undefined}
          data-moon-topup-dialog
          onCloseAutoFocus={onClosed}
          onOpenAutoFocus={event => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus({ preventScroll: true });
          }}
        >

          <div className={styles.scroll}>
            <div className={styles.headerWrap}>
              <header className={styles.header}>
                <Dialog.Close className={styles.closeButton} aria-label={t("Назад")}>
                  <ArrowLeft size={24} strokeWidth={2} />
                </Dialog.Close>
                <div className={styles.balance}>
                  <span>{t("Баланс")}</span>
                  <strong>
                    <GlassMoon variant="balance" size={17} />
                    {formattedBalance}
                  </strong>
                </div>
              </header>
            </div>

            <div className={styles.container}>
              <div className={styles.hero}>
                <div className={styles.heroMoonWrap} aria-hidden="true">
                  {SPARKLES.map((spark, index) => (
                    <span key={index} className={styles.skyStar} style={{
                      left: "50%",
                      top: "50%",
                      width: spark.size,
                      height: spark.size,
                      ["--sx" as string]: spark.sx + "px",
                      ["--sy" as string]: spark.sy + "px",
                      ["--dx" as string]: spark.dx + "px",
                      ["--dy" as string]: spark.dy + "px",
                      ["--rot" as string]: spark.rot + "deg",
                      animationDelay: spark.delay + "s",
                      animationDuration: spark.duration + "s",
                    }} />
                  ))}
                  <GlassMoon variant="hero" size={74} stars={false} />
                </div>
                <Dialog.Title className={styles.title}>{t("Купить Луны")}</Dialog.Title>
                <Dialog.Description className={styles.subtitle}>
                  {t("Дарите подарки за Луны в чате или из профиля друга.")}
                </Dialog.Description>
              </div>

              <div className={styles.group}>
                <div className={styles.options} role="radiogroup" aria-label={t("Пакеты Лун")}>
                  <span
                    aria-hidden="true"
                    className={styles.selection}
                    style={{ transform: `translateY(calc(${selectedIndex} * (var(--option-height) + var(--option-gap))))` }}
                  />
                  {PRIMARY_PACKAGES.map(renderRow)}
                  <AnimatePresence initial={false}>
                    {visibleExtras.map(pack => (
                      <motion.div
                        key={pack.amount}
                        className={styles.extraWrap}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: reduced ? 0 : 0.24, ease: PANEL_EASE }}
                      >
                        {renderRow(pack)}
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>

                <button
                  type="button"
                  className={styles.moreButton}
                  aria-expanded={showMore}
                  onClick={() => setShowMore(current => !current)}
                >
                  <span>{showMore ? t("Свернуть") : t("Показать другие варианты")}</span>
                  <ChevronDown size={17} className={styles.chevron} data-open={showMore || undefined} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>


        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
