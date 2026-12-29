"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useReducedMotion } from "framer-motion";
import { useTranslation } from "@/components/LocaleProvider";
import { claimGiftArrival, isGiftArrivalPending, watchGiftArrival } from "@/lib/client/gift-arrivals";
import { watchGiftMotion } from "@/lib/client/gift-motion";
import { watchGiftViewport } from "@/lib/client/gift-viewport";
import { LottieSticker } from "../common/LottieSticker";
import { useGiftStatus } from "./useGiftStatus";
import { moonAmount } from "./moonAmount";
import { giftExchangeDeadline, giftExchangeValue, giftByKind, isGreeting, type GiftPeer, type GiftReceipt } from "@/lib/gifts";
import { buildGiftUpgradeBackdropStyle } from "@/lib/gift-upgrade-palettes";
import { giftUpgradedTitle } from "@/lib/gift-upgrades";
import { getGiftUpgradeModelName } from "@/lib/gift-upgrade-names";
import { GiftArt } from "./GiftArt";
import { useGifts } from "./GiftProvider";
import styles from "./GiftMessage.module.css";

// Telemoji tgs/reactions/U+1F389_1.tgs (🎉).
const burst = "/telemoji/effect-1.tgs";

export function GiftMessage({ receipt, createdAt, peer, senderName, serviceStyle }: {
  senderName: string; serviceStyle?: React.CSSProperties;
  receipt: GiftReceipt; createdAt: string; peer?: GiftPeer;
}) {
  const { viewerId, openGifts } = useGifts();
  const t = useTranslation();
  const gift = giftByKind(receipt.kind);
  const received = receipt.recipientId === viewerId;
  const selfGift = received && receipt.selfGift === true;
  const status = useGiftStatus(receipt.id);
  const upgradedVariant = status?.upgradedVariant ?? receipt.upgradedVariant ?? null;
  const upgradedNumber = status?.upgradedNumber ?? receipt.upgradedNumber ?? null;
  const upgradeBackdrop = useMemo(
    () => gift && upgradedVariant ? buildGiftUpgradeBackdropStyle(gift.kind, upgradedVariant, receipt.id) : null,
    [gift, upgradedVariant, receipt.id],
  );
  const card = useRef<HTMLButtonElement>(null);
  const [celebration, setCelebration] = useState<{
    token: symbol; scene: HTMLElement; ready: boolean; onReady: () => void; onComplete: () => void;
  } | null>(null);
  const reduced = useReducedMotion();
  const art = useRef<HTMLSpanElement>(null), action = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (reduced || !gift || !art.current || !action.current) return;
    const stopArt = watchGiftMotion(art.current), stopAction = watchGiftMotion(action.current);
    return () => { stopArt(); stopAction(); };
  }, [gift, reduced]);
  useLayoutEffect(() => {
    const node = card.current;
    const viewport = node?.closest<HTMLElement>("[data-chat-message-viewport]");
    const scene = viewport?.closest<HTMLElement>("[data-chat-scene]");
    if (!node || !viewport || !scene || !viewerId) return;
    let stop: (() => void) | undefined;
    const claim = () => claimGiftArrival(viewerId, receipt.id);
    const unsubscribe = watchGiftArrival(viewerId, receipt.id, () => {
      if (reduced) { claim(); return; }
      stop = watchGiftViewport(node, viewport, {
        key: JSON.stringify([viewerId, receipt.id]),
        pending: () => isGiftArrivalPending(viewerId, receipt.id),
        start(finish, mayStart) {
          const token = Symbol();
          let cancelled = false, started = false, completed = 0;
          const onReady = () => {
            if (cancelled || started || !mayStart()) return;
            // A card scrolled away before the asset is ready has not played.
            if (!claim()) { finish(); return; }
            started = true;
            setCelebration(current => current?.token === token ? { ...current, ready: true } : current);
          };
          // A missing renderer must not keep an invisible overlay mounted forever.
          const deadline = window.setTimeout(() => {
            if (started || mayStart()) { claim(); finish(); }
          }, 6000);
          setCelebration({ token, scene, ready: false, onReady, onComplete: () => { if (!cancelled && ++completed === 2) finish(); } });
          return () => {
            cancelled = true;
            window.clearTimeout(deadline);
            setCelebration(current => current?.token === token ? null : current);
          };
        },
      });
    });
    return () => { unsubscribe(); stop?.(); };
  }, [viewerId, receipt.id, reduced]);
  if (!gift) return <span className="chat-service-pill">{t("Подарок")}</span>;
  const amount = moonAmount(giftExchangeValue(receipt.price));
  function caption() {
    if (status?.exchangedMoons || status?.exchanged) {
      return received ? t("Вы обменяли подарок") : t("{0} обменял подарок", { 0: peer?.displayName || senderName });
    }
    const greeting = upgradedVariant ? null : (selfGift ? status?.greeting : receipt.greeting);
    if (isGreeting(greeting)) return greeting;
    if (upgradedVariant) {
      if (!received) return t("Получатель улучшил этот подарок!");
      if (!status) return t("Улучшенный подарок добавлен в вашу коллекцию.");
      return t(status.displayed ? "Улучшенный подарок отображается у вас в профиле." : "Улучшенный подарок скрыт из профиля.");
    }
    if (Date.now() >= giftExchangeDeadline(createdAt)) {
      if (!received) return t("Вы отправили подарок");
      if (!status) return t("Вы получили подарок.");
      return t(status.displayed ? "Подарок отображается у вас в профиле." : "Подарок скрыт из профиля.");
    }
    if (!received) return t("Получатель может показать подарок в профиле или обменять его на {0}.", { 0: amount });
    if (!status) return selfGift ? t("Подарок добавлен в вашу коллекцию.") : t("Вы получили подарок.");
    return status.displayed
      ? t("Подарок отображается у вас в профиле. Вы также можете обменять его на {0}.", { 0: amount })
      : t("Подарок скрыт из профиля. Вы можете обменять его на {0}.", { 0: amount });
  }
  return (
    <div className="flex min-w-0 flex-col items-center gap-1.5">
      <span className="chat-service-pill" style={serviceStyle}>
        <span>{selfGift ? t("Вы купили подарок себе за") : received ? t("{0} отправил(а) Вам подарок стоимостью", { 0: senderName }) : t("Вы отправили подарок стоимостью")}{" "}<strong className="whitespace-nowrap">{moonAmount(receipt.price)}</strong></span>
      </span>
      <button ref={card} data-arriving={celebration?.ready && !reduced ? "true" : undefined}
        data-upgraded-card={upgradeBackdrop ? "true" : undefined}
        type="button" className={styles.card}
        style={upgradeBackdrop ? ({ "--gift-ribbon": upgradeBackdrop.ribbon } as CSSProperties) : undefined}
        onClick={() => openGifts({ view: "receipt", receipt: upgradedVariant ? { ...receipt, upgradedVariant, greeting: null, ...(upgradedNumber != null ? { upgradedNumber } : {}) } : receipt, createdAt, peer })}
      >
        {upgradeBackdrop && <span className={styles.backdrop} style={upgradeBackdrop.tile} aria-hidden="true" />}
        {upgradeBackdrop && upgradedNumber != null && (
          <span className={styles.ribbon} aria-hidden="true"><span>#{upgradedNumber}</span></span>
        )}
        <span ref={art} className={styles.art} data-chat-gift-art><GiftArt inFeed gift={gift} upgradedVariant={upgradedVariant} /></span>
        <strong>{upgradedVariant ? (getGiftUpgradeModelName(gift.kind, upgradedVariant) ?? giftUpgradedTitle(gift.kind) ?? t(gift.title)) : t("Подарок")}</strong>
        <span className={styles.caption}>{caption()}</span>
        <span ref={action} className={styles.action} data-gift-action>
          <span aria-hidden="true" />
          {t("Посмотреть")}
          <span aria-hidden="true" />
        </span>
        {celebration && !reduced && createPortal(
          <div className={styles.celebration} data-gift-celebration data-ready={celebration.ready || undefined} aria-hidden="true">
            <LottieSticker src={burst} renderer="canvas" pixelRatioLimit={1} loop={false} onReady={celebration.onReady} onComplete={celebration.onComplete} />
            <LottieSticker src={burst} renderer="canvas" pixelRatioLimit={1} loop={false} onReady={celebration.onReady} onComplete={celebration.onComplete} />
          </div>, celebration.scene
        )}
      </button>
    </div>
  );
}
