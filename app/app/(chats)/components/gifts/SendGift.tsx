"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { watchGiftMotion } from "@/lib/client/gift-motion";
import { queueGiftArrival } from "@/lib/client/gift-arrivals";
import { useReducedMotion } from "framer-motion";
import { MediaAvatar } from "@/components/ui/media";
import { useTranslation, useLanguage } from "@/components/LocaleProvider";
import { ApiRequestError, apiRequest } from "@/lib/client/http";
import { showAppToast } from "@/lib/client/app-toast";
import { GIFT_SENT_EVENT, MOONS_UPDATED_EVENT } from "@/lib/client/local-updates";
import { getComposerVisualStyle } from "@/lib/client/panel-visual";
import { moonAmount } from "./moonAmount";
import moons from "../common/SettingsMoons.module.css";
import message from "./GiftMessage.module.css";
import { giftExchangeValue, GIFTS, GIFT_TEXT_LIMIT, type Gift, type GiftItem, type GiftPeer, type Greeting } from "@/lib/gifts";
import { GlassMoon } from "../common/GlassMoon";
import type { RealtimeMessagePayload } from "../../types";
import { confirmMoonWallet, useMoonBalance } from "@/lib/client/use-moon-balance";
import { readMoonWalletSnapshot, type MoonWalletSnapshot } from "@/lib/moon-wallet-live";
import { useGifts } from "./GiftProvider";
import { Dialog } from "radix-ui";
import { ArrowLeft, X } from "lucide-react";
import { PrivacyToggleRow, ProfileMediaTab, ScrollableTabsBar } from "../../client/profile-primitives";
import { GiftArt } from "./GiftArt";
import { GiftGridTile, GiftSparkles } from "./GiftParts";
import styles from "./GiftDialog.module.css";

type OrderResult = { id: string; balance: number; wallet?: MoonWalletSnapshot; message: RealtimeMessagePayload | null; collectionGift?: GiftItem };
type Order = { hideSender: boolean; gift: Gift; requestId: string; greeting: Greeting | null };

function GiftCatalog({ choose, collectible, setCollectible, soldOut }: {
  choose: (gift: Gift) => void; collectible: boolean; setCollectible: (value: boolean) => void; soldOut: string[];
}) {
  const t = useTranslation();
  const reduced = useReducedMotion();
  const catalog = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(collectible);
  const resize = useRef<Animation | null>(null);

  // Let the old tiles fade before replacing them. Keep the scroll range intact
  // until the new grid is mounted, including when a transition is reversed.
  useLayoutEffect(() => {
    const box = catalog.current;
    const tiles = grid.current;
    if (!box || !tiles) return;
    if (reduced) {
      resize.current?.cancel();
      box.style.height = "";
      setShown(collectible);
      return;
    }
    if (shown !== collectible) {
      const exit = tiles.animate([
        { opacity: 0, transform: "scale(.96)" },
      ], { duration: 130, easing: "ease-in", fill: "forwards" });
      exit.onfinish = () => {
        box.style.height = box.offsetHeight + "px";
        resize.current?.cancel();
        setShown(collectible);
      };
      return () => { exit.onfinish = null; exit.cancel(); };
    }
    if (!box.style.height) return;
    const start = box.style.height;
    const end = tiles.offsetHeight + "px";
    box.style.height = "";
    const easing = "cubic-bezier(.22,.75,.22,1)";
    resize.current = box.animate([{ height: start }, { height: end }], { duration: 350, easing });
    const enter = tiles.animate([
      { opacity: 0, transform: "scale(.96)" },
      { opacity: 1, transform: "scale(1)" },
    ], { duration: 270, easing });
    return () => enter.cancel();
  }, [collectible, shown, reduced]);

  return (
    <>
      <ScrollableTabsBar className="justify-center my-2">
        <ProfileMediaTab selected={!collectible} onClick={() => setCollectible(false)}>{t("Все")}</ProfileMediaTab>
        <ProfileMediaTab selected={collectible} onClick={() => setCollectible(true)}>{t("Коллекционные")}</ProfileMediaTab>
      </ScrollableTabsBar>
      <div ref={catalog} className={styles.catalog}>
        <div ref={grid} className={styles.grid} inert={shown !== collectible}>
          {GIFTS.filter(gift => !shown || "unique" in gift).map(gift => (
            <GiftGridTile
              key={gift.kind} gift={gift} soldOut={soldOut.includes(gift.kind)} onSelect={() => choose(gift)}
              label={t("{0} за {1} Лун", { 0: t(gift.title), 1: gift.price })}
            >
              <span className={styles.price}><GlassMoon variant="balance" size={16} />{gift.price}</span>
            </GiftGridTile>
          ))}
        </div>
      </div>
    </>
  );
}

export function SendGift({ peer, target, busy, setBusy, onSent }: {
  onSent: () => void;
  peer: GiftPeer; target?: "saved"; busy: boolean; setBusy: (busy: boolean) => void;
}) {
  const t = useTranslation();
  const { viewerId } = useGifts();
  const saved = target === "saved";
  const [order, setOrder] = useState<Order | null>(null);
  const [collectible, setCollectible] = useState(false);
  const [soldOut, setSoldOut] = useState<string[]>([]);
  const editing = !!order;
  useEffect(() => {
    if (editing) return;
    let active = true;
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const stock = await apiRequest<{ soldOut: string[] }>("/api/settings/gifts?stock=1");
        if (active && Array.isArray(stock?.soldOut)) setSoldOut(stock.soldOut);
      } catch { /* The purchase transaction always checks the limit. */ }
    };
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [editing]);
  const router = useRouter();
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const lock = useRef(false);
  const { locale } = useLanguage();
  const { balance, failed, retry } = useMoonBalance(true, viewerId, false);
  const formatted = balance === null ? "—" : new Intl.NumberFormat(locale).format(balance);
  const panelStyle = order ? getComposerVisualStyle(document.documentElement.dataset.appTransparentVisual === "true") : undefined;

  const page = useRef<HTMLDivElement>(null);
  const previousHeight = useRef(0);
  const catalogScroll = useRef(0);
  const heightAnimation = useRef<Animation | null>(null);
  const reduced = useReducedMotion();
  const actionPreview = useRef<HTMLSpanElement>(null);
  useEffect(() => { if (actionPreview.current && !reduced) return watchGiftMotion(actionPreview.current); }, [editing, reduced]);

  useLayoutEffect(() => {
    const node = page.current;
    const dialog = node?.parentElement;
    if (!node || !dialog || !previousHeight.current) return;
    if (!editing) node.scrollTop = catalogScroll.current;
    const start = previousHeight.current;
    previousHeight.current = 0;
    if (reduced) return;
    const end = dialog.offsetHeight;
    const easing = "cubic-bezier(.22,.75,.22,1)";
    if (start !== end) {
      heightAnimation.current = dialog.animate(
        [{ height: start + "px" }, { height: end + "px" }],
        { duration: 310, easing },
      );
    }
    node.animate(
      [{ opacity: 0, transform: editing ? "translateX(20px)" : "translateX(-20px)" },
       { opacity: 1, transform: "translateX(0)" }],
      { duration: 300, easing },
    );
  }, [editing, reduced]);

  function select(gift?: Gift) {
    if (page.current) {
      previousHeight.current = page.current.parentElement?.offsetHeight ?? 0;
      heightAnimation.current?.cancel();
      if (gift) catalogScroll.current = page.current.scrollTop;
    }
    setError("");
    setUncertain(false);
    setOrder(gift ? { gift, hideSender: false, requestId: crypto.randomUUID(), greeting: null } : null);
  }

  async function send() {
    if (!order || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<OrderResult>("/api/settings/gifts", {
        method: "POST",
        timeoutMs: 15000,
        body: JSON.stringify({
          ...(saved ? { target: "saved" } : {}),
          recipientId: peer.id, kind: order.gift.kind, expectedPrice: order.gift.price,
          requestId: order.requestId, hideSender: order.hideSender, greeting: order.greeting,
        }),
      });
      if (saved && (result.message?.chatType !== "saved" || result.message.fromLink !== "saved" ||
          result.message.senderId !== viewerId || result.message.systemPayload?.metadata?.gift?.selfGift !== true ||
          result.message.systemPayload.metadata.gift.id !== result.id || result.message.systemPayload.metadata.gift.recipientId !== viewerId)) {
        // Retry the same request if the receipt is malformed, not a second order.
        throw new Error("Missing Saved gift receipt");
      }
      const wallet = readMoonWalletSnapshot(result.wallet, viewerId);
      if (wallet) confirmMoonWallet(viewerId, wallet);
      else window.dispatchEvent(new Event(MOONS_UPDATED_EVENT));
      onSent();
      if (result.message) {
        queueGiftArrival(viewerId, result.id);
        const event = new CustomEvent(GIFT_SENT_EVENT, {
          detail: { ...result.message, ...(wallet ? { wallet } : {}), ...(saved && result.collectionGift ? { collectionGift: result.collectionGift } : {}) },
          cancelable: true,
        });
        if (window.dispatchEvent(event)) {
          // A standalone profile has no mounted chat workspace.
          router.push(`/app?chat=${encodeURIComponent(result.message.fromLink)}&chatType=${saved ? "saved" : "direct"}`);
        }
      } else {
        showAppToast({ type: "success", title: t("Подарок отправлен") });
      }
    } catch (reason) {
      if (reason instanceof ApiRequestError && reason.status >= 400 && reason.status < 500) {
        setUncertain(false);
        const details = reason.details;
        if (reason.status === 409 && details && typeof details === "object" &&
            "code" in details && details.code === "LOW_BALANCE") {
          setUncertain(false);
          showAppToast({ type: "error", title: t("Недостаточно Лун") });
        } else {
          if (details && typeof details === "object" && "code" in details && details.code === "SOLD_OUT") {
            setSoldOut(current => [...current, order.gift.kind]);
          } else setError(t(reason.message));
        }
        if (reason.status === 409) retry();
      } else {
        // Reuse the exact same order until the committed result is known.
        setUncertain(true);
        setError(saved
          ? t("Подтверждение покупки не пришло. Проверьте этот заказ без повторного списания.")
          : t("Ответ задерживается. Проверьте отправку без повторного списания."));
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <header className={styles.sendHeader}>
        {order && !uncertain ? (
          <button type="button" disabled={busy} onClick={() => select()} aria-label={t("Назад")}>
            <ArrowLeft size={25} strokeWidth={2.25} />
          </button>
        ) : (
          <Dialog.Close disabled={busy} aria-label={t("Закрыть")}><X size={24} strokeWidth={2.25} /></Dialog.Close>
        )}
        {failed ? <button className={styles.retry} type="button" onClick={retry}>{t("Обновить баланс")}</button> :
          <div className={styles.balance}>
            {t("Баланс")}
            <strong><GlassMoon variant="balance" size={17} />{formatted}</strong>
          </div>}
      </header>
      <div ref={page} className={styles.scroll + " " + styles.sendScroll} key={order?.gift.kind ?? "catalog"}>
        {!order ? (
          <>
            <div className={styles.recipient + " " + moons.moonPalette}>
              <GiftSparkles />
              <MediaAvatar className="size-[76px]" alt={peer.displayName} src={peer.avatarUrl} autoPlay={false} />
            </div>
            <Dialog.Title className={styles.sendTitle}>{saved ? t("Подарок себе") : t("Отправить подарок")}</Dialog.Title>
            <p className={styles.intro}>
              {saved
                ? t("Выберите подарок для себя. Он появится в «Избранном» и в вашей коллекции.")
                : t("Дарите подарки! {0} сможет сохранить их в профиле или обменять на Луны.", { 0: peer.displayName })}
            </p>
            <GiftCatalog choose={select} collectible={collectible} setCollectible={setCollectible} soldOut={soldOut} />
          </>
        ) : (
          <div>
            <div className={styles.previewPrice} style={panelStyle}>{saved ? t("Вы купите подарок себе за") : t("Вы отправили подарок стоимостью")} <strong>{moonAmount(order.gift.price)}</strong></div>
            <div className={message.card + " " + styles.preview} style={panelStyle}>
              <span className={message.art}><GiftArt gift={order.gift} /></span>
              <Dialog.Title className="font-semibold text-base">{saved ? t("Подарок себе") : t("Подарок для {0}", { 0: peer.displayName })}</Dialog.Title>
              <span className={message.caption}>
                {order.greeting?.trim() || (saved
                  ? t("Подарок появится в «Избранном».")
                  : t("Получатель может показать подарок в профиле или обменять его на {0}.", { 0: moonAmount(giftExchangeValue(order.gift.price)) }))}
              </span>
              <span ref={actionPreview} className={message.action} aria-hidden="true">
                <span />{t("Посмотреть")}<span />
              </span>
            </div>
            <label className={styles.note} style={{ ...panelStyle, boxShadow: "none" }}>
              <textarea
                rows={1} maxLength={GIFT_TEXT_LIMIT} disabled={busy || uncertain}
                aria-label={t("Текст подарка")} placeholder={t("Ваше сообщение (необязательно)")}
                value={order.greeting ?? ""}
                onChange={event => setOrder({ ...order, greeting: event.target.value })}
                onKeyDown={event => { if (event.key !== "Escape") event.stopPropagation(); }}
              />
            </label>
            <div className={styles.privateRow} style={panelStyle}>
              <PrivacyToggleRow label={t("Скрыть моё имя")} checked={order.hideSender} disabled={busy || uncertain}
                onChange={() => setOrder({ ...order, hideSender: !order.hideSender })} />
            </div>
            <p className={styles.privacyHelp}>
              {saved
                ? t("Если вы покажете подарок в профиле, вместо имени появится «Аноним», а посетители увидят подпись. Пока подарок скрыт, подпись видите только вы.")
                : t("Если скрыть имя, только получатель увидит ваше имя и подпись. В профиле вместо имени появится «Аноним».")}
            </p>
            {error && <p className={styles.error} role="alert">{error}</p>}
            <button
              className={styles.primary} type="button" onClick={() => void send()} aria-busy={busy}
              disabled={busy || soldOut.includes(order.gift.kind)}
            >
              {soldOut.includes(order.gift.kind) ? t("Распродан") : busy ? (saved ? t("Покупаем…") : t("Отправляем…")) : uncertain ? (saved ? t("Проверить покупку") : t("Проверить отправку")) : (
                <>{saved ? t("Купить за") : t("Отправить подарок за")} <GlassMoon variant="balance" size={17} />{order.gift.price}</>
              )}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
