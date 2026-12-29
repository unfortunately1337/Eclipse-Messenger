"use client";

import { useTranslation } from "@/components/LocaleProvider";
import { cn } from "@/lib/utils";
import styles from "./MoonBalancePill.module.css";
import moonStyles from "./SettingsMoons.module.css";
import { GlassMoon } from "./GlassMoon";

export type MoonBalancePillProps = {
  formattedBalance: string;
  onOpen?: () => void;
  className?: string;
  "aria-controls"?: string;
  "aria-expanded"?: boolean;
};

/** The host supplies a known positive balance; this view doesn't fetch data. */
export function MoonBalancePill({ formattedBalance, onOpen, className, ...aria }: MoonBalancePillProps) {
  const t = useTranslation();
  const balance = formattedBalance?.trim();
  if (!balance) return null;

  const label = t("Баланс");
  const description = `${label} (${t("Луны")}): ${balance}`;

  const contents = (
    <span className={styles.glass} aria-hidden="true">
      <span className={styles.label}>{label}:</span>
      <span className={styles.moon}>
        <GlassMoon variant="balance" size={15} />
      </span>
      <span data-moon-balance-amount className={styles.amount}>{balance}</span>
    </span>
  );
  const classes = cn(moonStyles.moonPalette, styles.button, className);
  if (!onOpen) return (
    <span data-public-moon-balance role="img" aria-label={description} className={cn(classes, styles.readOnly)}>
      {contents}
    </span>
  );
  return (
    <button type="button" data-moon-balance-pill className={classes}
      aria-label={description} title={description} onClick={onOpen} {...aria}>
      {contents}
    </button>
  );
}
