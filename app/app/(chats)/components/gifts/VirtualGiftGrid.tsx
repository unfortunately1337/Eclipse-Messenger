"use client";

import type { ReactNode } from "react";
import { VirtualGrid } from "../common/VirtualGrid";
import styles from "./GiftDialog.module.css";

export function VirtualGiftGrid<T extends { id: string }>({ items, render, inProfile, loadNext }: {
  items: T[]; render: (item: T, index: number) => ReactNode; inProfile: boolean; loadNext?: () => void;
}) {
  return <VirtualGrid items={items} render={render} columns={3} overscan={inProfile ? 1 : 2}
    className={styles.grid} loadNext={loadNext}
    attributes={{ "data-gift-grid": true, "data-gift-count": items.length, "data-profile-gift-grid": inProfile || undefined }} />;
}
