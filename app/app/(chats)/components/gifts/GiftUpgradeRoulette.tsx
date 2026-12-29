"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import type { Gift } from "@/lib/gifts";
import { giftArtPaths, giftNeedsSvgRenderer, listGiftUpgradeVariants, type UpgradeableGiftKind } from "@/lib/gift-upgrades";
import { LottieSticker, preloadLottieSticker } from "../common/LottieSticker";
import styles from "./GiftUpgradeRoulette.module.css";

const SLOT_SIZE = 92;
const SLOT_GAP = 10;
const SLOT_STEP = SLOT_SIZE + SLOT_GAP;
const REEL_LENGTH = 54;
const WINNER_INDEX = 42;
const SPIN_DURATION_MS = 6400;
const MIDPOINT_MS = Math.round(SPIN_DURATION_MS / 2);
const INITIAL_LIVE_END = 5;
const LANDING_LIVE_START = WINNER_INDEX - 8;
const LANDING_LIVE_END = WINNER_INDEX + 3;
const LANDING_ACTIVATE_MS = 500;
const PRELOAD_DELAY_MS = 120;
const PRELOAD_CONCURRENCY = 2;

function revealSticker(element: HTMLDivElement) {
  element.dataset.ready = "true";
}

function shufflePick(pool: string[], avoid?: string): string {
  if (pool.length <= 1) return pool[0];
  let pick = pool[Math.floor(Math.random() * pool.length)];
  if (pick === avoid) {
    pick = pool[(pool.indexOf(pick) + 1) % pool.length];
  }
  return pick;
}

/** Inline CS:GO-style horizontal case strip rendered directly inside the gift hero slot (no center line). */
export function GiftUpgradeRoulette({
  gift,
  winner,
  onMidpoint,
  onRevealed,
}: {
  gift: Gift & { kind: UpgradeableGiftKind };
  winner: string | null;
  onMidpoint?: () => void;
  onRevealed: () => void;
}) {
  const reduced = useReducedMotion();
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const midpointFiredRef = useRef(false);
  const revealFiredRef = useRef(false);
  const onMidpointRef = useRef(onMidpoint);
  onMidpointRef.current = onMidpoint;
  const onRevealedRef = useRef(onRevealed);
  onRevealedRef.current = onRevealed;
  const [spinning, setSpinning] = useState(false);
  const [landing, setLanding] = useState(false);
  const [translateX, setTranslateX] = useState(0);

  // Build filler reel once per gift kind so visible slots never jump when the server response arrives.
  const baseReel = useMemo(() => {
    const pool = listGiftUpgradeVariants(gift.kind);
    const items: string[] = [];
    for (let i = 0; i < REEL_LENGTH; i++) {
      items.push(shufflePick(pool, items[i - 1]));
    }
    return items;
  }, [gift.kind]);

  // Visual filler reel; the real winning variant comes exclusively from server CSPRNG.
  const reel = useMemo(() => {
    if (!winner) return baseReel;
    const pool = listGiftUpgradeVariants(gift.kind);
    const items = [...baseReel];
    items[WINNER_INDEX] = winner;
    if (items[WINNER_INDEX - 1] === winner) items[WINNER_INDEX - 1] = shufflePick(pool, winner);
    if (items[WINNER_INDEX + 1] === winner) items[WINNER_INDEX + 1] = shufflePick(pool, winner);
    return items;
  }, [baseReel, gift.kind, winner]);

  const fireReveal = () => {
    if (revealFiredRef.current) return;
    revealFiredRef.current = true;
    onRevealedRef.current();
  };

  useEffect(() => {
    if (!winner || reduced) return;
    let cancelled = false;
    let startTimer: ReturnType<typeof setTimeout> | null = null;
    // Prioritize the winner and center-out neighbors so every slowing slot is already cached.
    const order: number[] = [];
    for (let offset = 0; offset <= LANDING_LIVE_END - LANDING_LIVE_START; offset++) {
      const right = WINNER_INDEX + offset;
      const left = WINNER_INDEX - offset;
      if (offset === 0) order.push(WINNER_INDEX);
      else {
        if (left >= LANDING_LIVE_START) order.push(left);
        if (right <= LANDING_LIVE_END) order.push(right);
      }
    }
    const queue = Array.from(new Set(order.map(idx => giftArtPaths(gift.kind, reel[idx]).tgs)));
    let cursor = 0;
    const runWorker = async () => {
      while (!cancelled && cursor < queue.length) {
        const src = queue[cursor++];
        try {
          await preloadLottieSticker(src);
        } catch {
          // Keep static poster fallback when a TGS file fails to load.
        }
      }
    };
    // Defer prefetch slightly so the GPU spin transition launches cleanly on frame 1.
    startTimer = setTimeout(() => {
      const workers = Math.min(PRELOAD_CONCURRENCY, queue.length);
      for (let i = 0; i < workers; i++) {
        void runWorker();
      }
    }, PRELOAD_DELAY_MS);
    return () => {
      cancelled = true;
      if (startTimer) clearTimeout(startTimer);
    };
  }, [gift.kind, reel, winner, reduced]);

  useEffect(() => {
    if (!winner) return;
    if (reduced) {
      fireReveal();
      return;
    }
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let landingTimer: ReturnType<typeof setTimeout> | null = null;
    let midpointTimer: ReturnType<typeof setTimeout> | null = null;
    let raf1 = 0;
    let raf2 = 0;

    raf1 = requestAnimationFrame(() => {
      const vw = viewportRef.current?.clientWidth || 380;
      const targetCenter = WINNER_INDEX * SLOT_STEP + SLOT_SIZE / 2;
      const finalX = vw / 2 - targetCenter;
      raf2 = requestAnimationFrame(() => {
        setSpinning(true);
        setTranslateX(finalX);
        // Switch live Lottie mounts from start slots to the slowing landing window after the fast blur.
        landingTimer = setTimeout(() => setLanding(true), LANDING_ACTIVATE_MS);
        midpointTimer = setTimeout(() => {
          if (midpointFiredRef.current) return;
          midpointFiredRef.current = true;
          onMidpointRef.current?.();
        }, MIDPOINT_MS);
        fallbackTimer = setTimeout(fireReveal, SPIN_DURATION_MS + 180);
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      if (landingTimer) clearTimeout(landingTimer);
      if (midpointTimer) clearTimeout(midpointTimer);
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, [winner, reduced]);

  return (
    <div ref={viewportRef} className={styles.viewport} data-upgrade-roulette="true" aria-hidden="true">
      <div className={styles.centerGlow} />
      <div
        ref={trackRef}
        className={styles.track}
        style={{
          transform: `translate3d(${translateX}px, 0, 0)`,
          transition: spinning ? `transform ${SPIN_DURATION_MS}ms cubic-bezier(0.06, 0.9, 0.12, 1)` : "none",
        }}
        onTransitionEnd={event => {
          if (event.target === trackRef.current && spinning) {
            fireReveal();
          }
        }}
      >
        {reel.map((variant, index) => {
          const isWin = winner !== null && index === WINNER_INDEX;
          const { tgs, webp } = giftArtPaths(gift.kind, variant);
          const animateSlot = !reduced && (landing
            ? index >= LANDING_LIVE_START && index <= LANDING_LIVE_END
            : index <= INITIAL_LIVE_END);
          return (
            <div
              key={`${index}-${variant}`}
              className={styles.slot}
              data-winner-slot={isWin || undefined}
            >
              <span className={styles.slotArt}>
                {animateSlot && (
                  <LottieSticker
                    className={styles.sticker}
                    src={tgs}
                    renderer={giftNeedsSvgRenderer(gift.kind, variant) ? "svg" : "canvas"}
                    pixelRatioLimit={1.25}
                    revealAfterLoad
                    queueMount
                    retryDelay={300}
                    onReady={revealSticker}
                  />
                )}
                <span className={styles.poster} style={{ backgroundImage: `url(${webp})` }} />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
