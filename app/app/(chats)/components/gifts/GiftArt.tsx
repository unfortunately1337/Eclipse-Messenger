"use client";

import { memo, type CSSProperties } from "react";
import { useReducedMotion } from "framer-motion";
import type { Gift } from "@/lib/gifts";
import { giftArtPaths, giftNeedsSvgRenderer, isValidGiftUpgradeVariant } from "@/lib/gift-upgrades";
import { LottieSticker } from "../common/LottieSticker";
import styles from "./GiftArt.module.css";

function reveal(element: HTMLDivElement) {
  element.dataset.ready = "true";
}

// Optical frames from the opaque first-pose bounds, checked against the entire animation.
// Give poster and canvas the same layout box (including centering) without altering any TGS frame.
const placements: Partial<Record<Gift["kind"], CSSProperties>> = {};
const measurements = {
  "chocolate-heart": [.729, -.44, -1.86], bear: [.842, .34, 1.47],
  "pink-bouquet": [.747, -.15, -1.61], cake: [.732, 0, -.73],
  "ginger-cookie": [.76, 0, 0],
  rocket: [.853, .34, -1.66], box: [.809, 0, 0], ring: [.795, -.32, -.32],
  "spark-midnight": [.79, 1, 0], "spark-crimson": [.79, 1, 0],
  "hockey-mask": [.85, -.5, -.2], cigar: [.82, -.16, 3.5],
  frog: [.830, -2.28, 1.29], kitten: [.732, -.59, 0],
  hammer: [.70, -4.92, .41], shark: [.78, -.61, -1.52],
  cybertruck: [.74, -.58, .72], "golden-toilet": [.78, .15, .46],
} as const;
for (const kind of Object.keys(measurements) as (keyof typeof measurements)[]) {
  const [scale, x, y] = measurements[kind];
  placements[kind] = { width: (scale * 100) + "%", left: ((1 - scale) * 50 + x) + "%", top: ((1 - scale) * 50 + y) + "%" };
}
const upgradedPlacement: CSSProperties = { width: "86%", left: "7%", top: "7%" };

/** Posters also cover slow connections, reduced motion and offscreen stickers. */
export const GiftArt = memo(function GiftArt({ gift, upgradedVariant, inGrid = false, inFeed = false }: { gift: Gift; upgradedVariant?: string | null; inGrid?: boolean; inFeed?: boolean }) {
  const reduced = useReducedMotion();
  const upgraded = isValidGiftUpgradeVariant(gift.kind, upgradedVariant);
  const paths = giftArtPaths(gift.kind, upgradedVariant);
  const useSvg = (!inGrid && !inFeed && upgraded) || giftNeedsSvgRenderer(gift.kind, upgradedVariant);
  const pixelRatioLimit = inGrid ? 1 : inFeed ? 1.25 : 1.5;
  return (
    <span className={styles.art} aria-hidden="true">
      <span className={styles.frame} style={upgraded ? upgradedPlacement : placements[gift.kind]}>
      {!reduced && (
        <LottieSticker
          key={`${gift.kind}:${upgraded ? upgradedVariant : ""}`}
          className={styles.sticker}
          renderer={useSvg ? "svg" : "canvas"} pixelRatioLimit={pixelRatioLimit} revealAfterLoad visibleArtwork
          pauseOnScroll={inGrid || inFeed} queueMount={inGrid || inFeed}
          retryDelay={420}
          src={paths.tgs}
          onReady={reveal}
        />
      )}
      <span className={styles.poster} style={{ backgroundImage: `url(${paths.webp})` }} />
      </span>
    </span>
  );
});
