"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { fetchStickerAnimationData } from "@/lib/client/stickers";
import { loadLottiePlayer } from "@/lib/client/lottie-player";
import { GIFTS, giftByKind, profileGiftArt, type GiftItem, type GiftPeer, type GiftReceipt } from "@/lib/gifts";

const GiftDialog = dynamic(() => import("./GiftDialog"), { ssr: false });

export type GiftView =
  | { view: "send"; peer: GiftPeer; target?: "saved" }
  | { view: "collection"; profile: GiftPeer }
  | { view: "public"; item: GiftItem }
  | { view: "received"; giftId: string }
  | { view: "receipt"; receipt: GiftReceipt; createdAt: string; peer?: GiftPeer };

type GiftActions = { viewerId: string; openGifts: (view: GiftView) => void };
const GiftContext = createContext<GiftActions | null>(null);

export function useGifts() {
  const actions = useContext(GiftContext);
  if (!actions) throw new Error("Missing GiftProvider");
  return actions;
}

export function GiftProvider({ viewerId, children }: { viewerId: string; children: ReactNode }) {
  const [dialog, setDialog] = useState<GiftView | null>(null);
  const openGifts = useCallback((view: GiftView) => {
    // Overlap first-art download with the lazy dialog chunk, only on an explicit open.
    if (!document.hidden && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const publicGift = view.view === "public" ? giftByKind(view.item.kind) : undefined;
      const kind = view.view === "send" ? GIFTS[0].kind : publicGift ? profileGiftArt(publicGift).kind : view.view === "receipt" ? view.receipt.kind : null;
      if (kind) { void loadLottiePlayer(); void fetchStickerAnimationData("/gifts/" + kind + ".tgs").catch(() => {}); }
    }
    setDialog(view);
  }, []);
  const actions = useMemo(() => ({ viewerId, openGifts }), [viewerId, openGifts]);
  const dismiss = useCallback(() => setDialog(null), []);

  return (
    <GiftContext.Provider value={actions}>
      {children}
      {dialog && <GiftDialog initial={dialog} onDismiss={dismiss} />}
    </GiftContext.Provider>
  );
}
