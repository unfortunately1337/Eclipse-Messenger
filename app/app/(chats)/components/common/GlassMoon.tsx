"use client";

import { useId } from "react";
import { IoMoon } from "react-icons/io5";
import styles from "./SettingsMoons.module.css";

export function GlassMoon({ variant = "menu", size = 22, stars = true }: {
  variant?: "menu" | "hero" | "balance";
  size?: number;
  stars?: boolean;
}) {
  const moonFill = useId();
  return (
    <span className={styles.moonArt} aria-hidden="true" data-moon-variant={variant} data-wallet-moon={variant === "hero" || undefined}>
      <svg className={styles.moonPaint} width="0" height="0" focusable="false">
        <defs>
          <linearGradient id={moonFill} x1="15%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="var(--moon-highlight)" />
            <stop offset="39%" stopColor="var(--moon-tint)" stopOpacity=".38" />
            <stop offset="69%" stopColor="var(--moon-tint)" stopOpacity=".74" />
            <stop offset="100%" stopColor="var(--moon-highlight)" stopOpacity=".91" />
          </linearGradient>
        </defs>
      </svg>
      {stars && variant !== "balance" && (
        <span className={styles.moonStars}>
          {[0, 1, 2, 3, 4, 5].map(star => <span key={star} />)}
        </span>
      )}
      <IoMoon className={styles.moonIcon} size={size} focusable="false" style={{ fill: `url(#${moonFill})` }} />
    </span>
  );
}
