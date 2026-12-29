"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { anchoredMenuMotion } from "@/lib/client/panel-motion";
import { getProfileMenuVisualStyle } from "@/lib/client/panel-visual";
import { showAppToast } from "@/lib/client/app-toast";
import { Dialog } from "radix-ui";
import { BsIncognito } from "react-icons/bs";
import { RiPushpinFill } from "react-icons/ri";
import { MediaAvatar } from "@/components/ui/media";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, PinOff, Ellipsis, UserRound } from "lucide-react";
import { useLanguage, useTranslation } from "@/components/LocaleProvider";
import { ApiRequestError, apiRequest } from "@/lib/client/http";
import { moonAmount } from "./moonAmount";
import { GIFT_SENDER_PROFILE_EVENT, GIFTS_UPDATED_EVENT, MOONS_UPDATED_EVENT } from "@/lib/client/local-updates";
import { confirmMoonWallet } from "@/lib/client/use-moon-balance";
import { readMoonWalletSnapshot, type MoonWalletSnapshot } from "@/lib/moon-wallet-live";
import { giftExchangeDeadline, giftExchangeValue, giftByKind, giftIssueLimit, profileGiftArt, isGreeting, type GiftItem, type GiftPeer } from "@/lib/gifts";
import { GIFT_UPGRADE_PRICE, giftUpgradePrice, giftUpgradedTitle, isUpgradeableGiftKind, type UpgradeableGiftKind } from "@/lib/gift-upgrades";
import { getGiftUpgradeModelName } from "@/lib/gift-upgrade-names";
import { buildGiftUpgradeBackdropStyle } from "@/lib/gift-upgrade-palettes";
import { GlassMoon } from "../common/SettingsMoons";
import { GiftArt } from "./GiftArt";
import { GiftUpgradeRoulette } from "./GiftUpgradeRoulette";
import { useGifts, type GiftView } from "./GiftProvider";
import { useGiftPage } from "./useGiftPage";
import { VirtualGiftGrid } from "./VirtualGiftGrid";
import { GiftGridTile, GiftHeader, GiftHero } from "./GiftParts";
import styles from "./GiftDialog.module.css";

const WAIT_REEL_DIGITS = ["3", "7", "1", "9", "4", "0", "8", "2", "6", "5", "3"];

function SpinningUpgradeNumber({
  target,
  reduced,
}: {
  target: number | null;
  reduced: boolean;
}) {
  const reels = useMemo(() => {
    if (target == null) return null;
    const digits = String(target).split("");
    return digits.map((finalDigit, colIdx) => {
      const steps = 26 + colIdx * 6;
      const start = (Number(finalDigit) + colIdx * 3 + 4) % 10;
      const items = Array.from({ length: steps }, (_, n) => String((start + n) % 10));
      items.push(finalDigit);
      const durationMs = Math.max(4800, 5600 + colIdx * 240 - Math.max(0, digits.length - 3) * 180);
      return { items, durationMs };
    });
  }, [target]);

  if (reduced) {
    return <span className={styles.numCounter}>#…</span>;
  }

  return (
    <span className={styles.numCounter} aria-hidden="true">
      <span>#</span>
      {reels ? reels.map((reel, colIdx) => (
        <span
          key={`land-${target}-${colIdx}`}
          className={styles.numDigit}
          data-spinning="land"
          style={{ "--num-dur": `${reel.durationMs}ms` } as CSSProperties}
        >
          <span className={styles.numReel}>
            {reel.items.map((digit, i) => <span key={i}>{digit}</span>)}
          </span>
        </span>
      )) : [0, 1, 2].map(colIdx => (
        <span key={`wait-${colIdx}`} className={styles.numDigit} data-spinning="wait">
          <span className={styles.numReel} style={{ animationDelay: `${-colIdx * 110}ms` }}>
            {WAIT_REEL_DIGITS.map((digit, i) => <span key={i}>{digit}</span>)}
          </span>
        </span>
      ))}
    </span>
  );
}

const UPGRADE_STARS = Array.from({ length: 8 }, (_, index) => {
  const side = index % 2 === 0 ? -1 : 1;
  const spread = 24 + (index % 4) * 14;
  return {
    left: side < 0 ? `${-6 - (index % 3) * 8}px` : `calc(100% + ${6 + (index % 3) * 8}px)`,
    width: `${5 + (index % 3) * 2}px`,
    "--star-dx": `${side * spread}px`,
    "--star-dy": `${Math.round(((index % 3) - 1) * 18)}px`,
    animationDelay: `${60 + index * 38}ms`,
  } as CSSProperties;
});

function GiftBalanceRoll({
  rolling,
  align = "end",
  delayMs = 0,
  pulse = false,
  stars = 0,
  before,
  after,
}: {
  rolling: boolean;
  align?: "start" | "center" | "end";
  delayMs?: number;
  pulse?: boolean;
  stars?: number;
  before: ReactNode;
  after: ReactNode;
}) {
  if (!rolling) return <>{after}</>;
  const style = delayMs ? ({ "--roll-delay": `${delayMs}ms` } as CSSProperties) : undefined;
  return (
    <span className={styles.balanceRoll} data-align={align} data-pulse={pulse || undefined} style={style}>
      {stars > 0 && UPGRADE_STARS.slice(0, stars).map((starStyle, idx) => (
        <span
          key={idx}
          className={styles.creditStar}
          style={{ ...starStyle, animationDelay: `${delayMs + 60 + idx * 38}ms` }}
          aria-hidden="true"
        />
      ))}
      <span className={styles.balanceWindow}>
        <span className={styles.balanceOut} aria-hidden="true">{before}</span>
        <span className={styles.balanceIn}>{after}</span>
      </span>
    </span>
  );
}

type Saving = { onExchanged?: (amount: number) => void; busy: boolean; setBusy: (busy: boolean) => void };

function GiftPerson({ name, avatarUrl, link, anonymous, busy }: {
  name?: string | null; avatarUrl?: string | null; link?: string; anonymous?: boolean; busy: boolean;
}) {
  const t = useTranslation();
  const router = useRouter();
  if (anonymous) return (
    <span className={styles.from}>
      <span className={styles.anonymous}><BsIncognito aria-hidden size={15} /></span>
      <span>{t("Аноним")}</span>
    </span>
  );
  const label = name || t("Удалённый аккаунт");
  const content = <>
    <MediaAvatar className="size-6 shrink-0" alt={label} src={avatarUrl} autoPlay={false} />
    <span>{label}</span>
  </>;
  if (!link) return <span className={styles.from}>{content}</span>;
  return (
    <Dialog.Close aria-label={label} className={styles.from} disabled={busy} onClick={() => {
      const event = new CustomEvent(GIFT_SENDER_PROFILE_EVENT, { detail: link, cancelable: true });
      if (window.dispatchEvent(event)) router.push("/app/" + encodeURIComponent(link));
    }}>
      {content}
    </Dialog.Close>
  );
}

function GiftSender({ item, busy }: { item: GiftItem; busy: boolean }) {
  return (
    <GiftPerson
      anonymous={item.senderName === undefined}
      name={item.senderName}
      avatarUrl={item.senderAvatarUrl}
      link={item.senderLink}
      busy={busy}
    />
  );
}

export function GiftDetails({ item, recipient, back, busy, setBusy, profileArt = false, onExchanged }: Saving & {
  item: GiftItem; fromChat?: boolean; profileArt?: boolean; recipient?: string; back?: () => void;
}) {
  const t = useTranslation();
  const { locale } = useLanguage();
  const { viewerId } = useGifts();
  const [failed, setFailed] = useState(false);
  const lock = useRef(false);
  const gift = giftByKind(item.kind);
  const mine = item.displayed !== undefined;
  const [shown, setShown] = useState(item.displayed);
  const deadline = giftExchangeDeadline(item.createdAt);
  const [expired, setExpired] = useState(() => !(Date.now() < deadline));

  const [confirming, setConfirming] = useState<null | "exchange" | "upgrade">(null);
  const amount = moonAmount(giftExchangeValue(item.price));

  const [pinned, setPinned] = useState(!!item.pinned);
  const [upgradedVariant, setUpgradedVariant] = useState<string | null>(item.upgradedVariant ?? null);
  const [upgradedNumber, setUpgradedNumber] = useState<number | null>(item.upgradedNumber ?? null);
  const [upgradedAt, setUpgradedAt] = useState<string | null>(item.upgradedAt ?? null);
  const [ownerInfo, setOwnerInfo] = useState<{ name?: string | null; avatarUrl?: string | null; link?: string } | null>(
    item.ownerName ? { name: item.ownerName, avatarUrl: item.ownerAvatarUrl, link: item.ownerLink } : null,
  );
  const [upgradeSession, setUpgradeSession] = useState<{
    winner: string | null;
    payload?: { giftId: string; displayed: boolean; pinned?: boolean; upgradedVariant: string; upgradedNumber?: number; upgradedAt: string; greeting?: string | null; ownerName?: string | null; ownerAvatarUrl?: string | null; ownerLink?: string; wallet?: MoonWalletSnapshot };
  } | null>(null);
  const [upgradeMidRevealed, setUpgradeMidRevealed] = useState(false);
  const [upgradeRollActive, setUpgradeRollActive] = useState(false);
  const [upgradeJustFinished, setUpgradeJustFinished] = useState(false);
  const upgradeSessionRef = useRef<typeof upgradeSession>(null);
  upgradeSessionRef.current = upgradeSession;
  const upgradeGenRef = useRef(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const [exchangedOut, setExchangedOut] = useState(false);
  const exchangeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduced = useReducedMotion();

  const canUpgrade = Boolean(mine && !item.exchangedMoons && !upgradedVariant && gift && isUpgradeableGiftKind(gift.kind));
  const upgradePrice = gift ? giftUpgradePrice(gift.kind) : GIFT_UPGRADE_PRICE;
  const showUpgradedMeta = Boolean(upgradedVariant || (upgradeMidRevealed && upgradeSession?.payload));
  const activeVariant = upgradedVariant || (upgradeMidRevealed ? upgradeSession?.winner : null);
  const displayUpgradedNumber = upgradedNumber;
  const displayOwner = (upgradeMidRevealed && upgradeSession?.payload?.ownerName)
    ? {
        name: upgradeSession.payload.ownerName,
        avatarUrl: upgradeSession.payload.ownerAvatarUrl,
        link: upgradeSession.payload.ownerLink,
      }
    : ownerInfo;
  const displayDate = (upgradeMidRevealed && upgradeSession?.payload?.upgradedAt) || upgradedAt || item.createdAt;
  const collectionTitle = gift ? (giftUpgradedTitle(gift.kind) ?? t(gift.title)) : t("Подарок");
  const modelTitle = gift && activeVariant
    ? `${getGiftUpgradeModelName(gift.kind, activeVariant) ?? collectionTitle}${!upgradeSession && displayUpgradedNumber != null ? ` #${displayUpgradedNumber}` : ""}`
    : collectionTitle;
  const rollTransition = reduced
    ? { duration: 0 }
    : { duration: 0.42, ease: [0.18, 0.7, 0.21, 1] as const };
  const isRollingNow = !reduced && upgradeRollActive && showUpgradedMeta;
  const upgradeBackdrop = useMemo(
    () => gift && upgradedVariant ? buildGiftUpgradeBackdropStyle(gift.kind, upgradedVariant, item.id) : null,
    [gift, upgradedVariant, item.id],
  );

  useEffect(() => {
    if (exchangeTimer.current) {
      clearTimeout(exchangeTimer.current);
      exchangeTimer.current = null;
    }
    if (rollTimer.current) {
      clearTimeout(rollTimer.current);
      rollTimer.current = null;
    }
    upgradeGenRef.current += 1;
    upgradeSessionRef.current = null;
    lock.current = false;
    setBusy(false);
    setShown(item.displayed);
    setPinned(!!item.pinned);
    setUpgradedVariant(item.upgradedVariant ?? null);
    setUpgradedNumber(item.upgradedNumber ?? null);
    setUpgradedAt(item.upgradedAt ?? null);
    setOwnerInfo(item.ownerName ? { name: item.ownerName, avatarUrl: item.ownerAvatarUrl, link: item.ownerLink } : null);
    setUpgradeSession(null);
    setUpgradeMidRevealed(false);
    setUpgradeRollActive(false);
    setUpgradeJustFinished(false);
    setExchangedOut(false);
    setMenuOpen(false);
    setConfirming(null);
    setFailed(false);
    // Reset only when switching to a different gift so mid-spin refreshes cannot lock the dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, setBusy]);
  useEffect(() => {
    setShown(item.displayed);
    setPinned(!!item.pinned);
    if (upgradeSessionRef.current) return;
    if (item.upgradedVariant) setUpgradedVariant(item.upgradedVariant);
    if (item.upgradedNumber != null) setUpgradedNumber(item.upgradedNumber);
    if (item.upgradedAt) setUpgradedAt(item.upgradedAt);
    if (item.ownerName) setOwnerInfo({ name: item.ownerName, avatarUrl: item.ownerAvatarUrl, link: item.ownerLink });
  }, [item.displayed, item.pinned, item.upgradedVariant, item.upgradedNumber, item.upgradedAt, item.ownerName, item.ownerAvatarUrl, item.ownerLink]);
  useEffect(() => () => {
    upgradeGenRef.current += 1;
    upgradeSessionRef.current = null;
    if (rollTimer.current) {
      clearTimeout(rollTimer.current);
      rollTimer.current = null;
    }
    lock.current = false;
    setBusy(false);
  }, [setBusy]);
  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuWrapRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setMenuOpen(false);
        menuTriggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [menuOpen]);
  useEffect(() => () => {
    if (exchangeTimer.current) clearTimeout(exchangeTimer.current);
  }, []);
  useEffect(() => {
    const expire = () => { setExpired(true); setConfirming(curr => curr === "exchange" ? null : curr); };
    if (!(Date.now() < deadline)) { expire(); return; }
    setExpired(false);
    const timer = setTimeout(expire, deadline - Date.now());
    return () => clearTimeout(timer);
  }, [deadline]);

  async function updateGift(exchange: boolean, pin = false) {
    if (lock.current || !mine || item.exchangedMoons) return;
    if (exchange && Date.now() >= deadline) { setExpired(true); setConfirming(null); return; }
    lock.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const result = await apiRequest<{ giftId: string; displayed: boolean; pinned?: boolean; exchangedMoons?: number; wallet?: MoonWalletSnapshot }>("/api/settings/gifts", {
        method: "PATCH", body: JSON.stringify(pin ? { giftId: item.id, pinned: !pinned } : exchange ? { giftId: item.id, exchange: true } : { giftId: item.id, displayed: !shown }), timeoutMs: 12000,
      });
      setShown(result.displayed);
      setPinned(!!result.pinned);
      window.dispatchEvent(new CustomEvent(GIFTS_UPDATED_EVENT, { detail: result }));
      if (result.exchangedMoons) {
        const wallet = readMoonWalletSnapshot(result.wallet, viewerId);
        if (wallet) confirmMoonWallet(viewerId, wallet);
        else window.dispatchEvent(new Event(MOONS_UPDATED_EVENT));
        if (reduced) {
          onExchanged?.(result.exchangedMoons);
        } else {
          setExchangedOut(true);
          const exchangedAmount = result.exchangedMoons;
          exchangeTimer.current = setTimeout(() => {
            exchangeTimer.current = null;
            lock.current = false;
            setBusy(false);
            onExchanged?.(exchangedAmount);
          }, 250);
          return;
        }
      }
    } catch (error) {
      if ((error as {status?: number}).status === 410) { setExpired(true); setConfirming(null); return; }
      if (pin && (error as { status?: number }).status === 409) {
        showAppToast({ type: "error", title: t("Можно закрепить до 3 подарков") });
        return;
      }
      setFailed(true);
    } finally {
      if (!exchangeTimer.current) {
        lock.current = false;
        setBusy(false);
      }
    }
  }

  async function startUpgrade() {
    if (lock.current || !canUpgrade || !gift) return;
    const gen = upgradeGenRef.current;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    setMenuOpen(false);
    setConfirming(null);
    setUpgradeMidRevealed(false);
    setUpgradeRollActive(false);
    setUpgradeJustFinished(false);
    const starting = { winner: null };
    upgradeSessionRef.current = starting;
    setUpgradeSession(starting);
    try {
      const result = await apiRequest<{
        giftId: string;
        displayed: boolean;
        pinned?: boolean;
        upgradedVariant: string;
        upgradedNumber?: number;
        upgradedAt: string;
        ownerName?: string | null;
        ownerAvatarUrl?: string | null;
        ownerLink?: string;
        greeting?: string | null;
        wallet?: MoonWalletSnapshot;
      }>("/api/settings/gifts", {
        method: "PATCH",
        body: JSON.stringify({ giftId: item.id, upgrade: true }),
        timeoutMs: 12000,
      });
      if (upgradeGenRef.current !== gen) return;
      const next = { winner: result.upgradedVariant, payload: result };
      upgradeSessionRef.current = next;
      setUpgradeSession(next);
    } catch (error) {
      if (upgradeGenRef.current !== gen) return;
      upgradeSessionRef.current = null;
      setUpgradeSession(null);
      setUpgradeMidRevealed(false);
      setUpgradeRollActive(false);
      const details = error instanceof ApiRequestError ? error.details : null;
      if (error instanceof ApiRequestError && error.status === 409 && details && typeof details === "object" && "code" in details && details.code === "LOW_BALANCE") {
        showAppToast({ type: "error", title: t("Недостаточно Лун") });
      } else {
        showAppToast({ type: "error", title: error instanceof ApiRequestError ? t(error.message) : t("Не удалось улучшить подарок") });
      }
      lock.current = false;
      setBusy(false);
    }
  }

  function commitUpgradeReveal() {
    const payload = upgradeSessionRef.current?.payload;
    upgradeSessionRef.current = null;
    setUpgradeSession(null);
    lock.current = false;
    setBusy(false);
    if (!payload) return;
    setUpgradedVariant(payload.upgradedVariant);
    if (payload.upgradedNumber != null) setUpgradedNumber(payload.upgradedNumber);
    setUpgradedAt(payload.upgradedAt);
    setUpgradeJustFinished(true);
    if (payload.ownerName) {
      setOwnerInfo({ name: payload.ownerName, avatarUrl: payload.ownerAvatarUrl, link: payload.ownerLink });
    }
    const wallet = readMoonWalletSnapshot(payload.wallet, viewerId);
    if (wallet) confirmMoonWallet(viewerId, wallet);
    else window.dispatchEvent(new Event(MOONS_UPDATED_EVENT));
    window.dispatchEvent(new CustomEvent(GIFTS_UPDATED_EVENT, { detail: { ...payload, userId: viewerId } }));
  }

  return (
    <>
      <AnimatePresence>
        {upgradeBackdrop && (
          <motion.div
            key={`upgrade-bg:${upgradedVariant}`}
            data-upgraded-panel="true"
            className={styles.upgradeBackdrop}
            style={upgradeBackdrop.dialog}
            aria-hidden="true"
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduced ? undefined : { opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.72, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
      </AnimatePresence>
      <GiftHeader title={t("Подарок")} hideTitle closeLeft hideClose={Boolean(upgradeSession)} busy={busy} back={upgradeSession ? undefined : back} action={
        mine && !item.exchangedMoons && !confirming && !exchangedOut && !upgradeSession && (
          <div ref={menuWrapRef}>
            <button
              ref={menuTriggerRef}
              type="button"
              className={styles.more}
              data-liquid-glass
              disabled={busy}
              aria-label={t("Ещё")}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(open => !open)}
            >
              <Ellipsis size={22} />
            </button>
            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  role="menu"
                  aria-label={t("Ещё")}
                  data-profile-action-menu
                  className={styles.moreMenu}
                  style={{
                    ...getProfileMenuVisualStyle(typeof document !== "undefined" && document.documentElement.dataset.appTransparentVisual === "true"),
                    transformOrigin: "calc(100% - 18px) -26px",
                  }}
                  {...anchoredMenuMotion(reduced, "right")}
                >
                  <button type="button" role="menuitem" disabled={busy} onClick={() => { setMenuOpen(false); void updateGift(false); }}>
                    {shown ? <EyeOff size={19} /> : <Eye size={19} />}
                    <span>{t(shown ? "Скрыть" : "Показать")}</span>
                  </button>
                  <button type="button" role="menuitem" disabled={busy || !shown} onClick={() => { setMenuOpen(false); void updateGift(false, true); }}>
                    {pinned ? <PinOff size={19} /> : <RiPushpinFill size={19} />}
                    <span>{t(pinned ? "Открепить" : "Закрепить")}</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )
      } />
      {gift && <div className={styles.scroll}>
        <div className={styles.step + " " + styles.details}>
          <div className="relative flex min-h-[154px] w-full items-center justify-center">
            <AnimatePresence mode="wait" initial={false}>
              {upgradeSession && isUpgradeableGiftKind(gift.kind) ? (
                <motion.div
                  key="upgrade-reel"
                  className="w-full"
                  initial={reduced ? false : { opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduced ? undefined : { opacity: 0, scale: 0.92 }}
                  transition={{ duration: reduced ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
                >
                  <GiftUpgradeRoulette
                    gift={gift as typeof gift & { kind: UpgradeableGiftKind }}
                    winner={upgradeSession.winner}
                    onMidpoint={() => {
                      setUpgradeMidRevealed(true);
                      setUpgradeRollActive(true);
                      if (rollTimer.current) clearTimeout(rollTimer.current);
                      rollTimer.current = setTimeout(() => {
                        rollTimer.current = null;
                        setUpgradeRollActive(false);
                      }, 1250);
                    }}
                    onRevealed={commitUpgradeReveal}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key={`hero:${upgradedVariant ?? "base"}`}
                  className="w-full"
                  initial={reduced ? false : upgradedVariant ? { opacity: 0, scale: 0.72 } : false}
                  animate={exchangedOut && !reduced ? { opacity: 0, scale: 0.62, y: -12, filter: "blur(6px)" } : { opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
                  exit={reduced ? undefined : { opacity: 0, scale: 0.78 }}
                  transition={upgradedVariant && !exchangedOut && !reduced ? { type: "spring", stiffness: 280, damping: 20 } : { duration: reduced ? 0 : 0.24, ease: [0.4, 0, 0.2, 1] }}
                >
                  <GiftHero gift={profileArt ? profileGiftArt(gift) : gift} upgradedVariant={upgradedVariant} />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <h3 className={styles.name}>
            {showUpgradedMeta ? (
              <GiftBalanceRoll
                rolling={isRollingNow}
                align="center"
                pulse
                stars={8}
                before={t("Подарок")}
                after={modelTitle}
              />
            ) : t("Подарок")}
          </h3>
          <dl className={styles.facts}>
            {(showUpgradedMeta || !("recipientId" in item)) && (
              <div>
                <dt>
                  {showUpgradedMeta ? (
                    <GiftBalanceRoll
                      rolling={isRollingNow}
                      align="start"
                      delayMs={60}
                      before={t("От")}
                      after={t("Владелец")}
                    />
                  ) : t("От")}
                </dt>
                <dd>
                  {showUpgradedMeta ? (
                    <GiftBalanceRoll
                      rolling={isRollingNow}
                      align="end"
                      delayMs={110}
                      before={!("recipientId" in item) ? <GiftSender item={item} busy={busy} /> : null}
                      after={
                        <GiftPerson
                          name={displayOwner?.name ?? recipient ?? (mine ? t("Вы") : null)}
                          avatarUrl={displayOwner?.avatarUrl}
                          link={displayOwner?.link}
                          busy={busy}
                        />
                      }
                    />
                  ) : <GiftSender item={item} busy={busy} />}
                </dd>
              </div>
            )}
            <AnimatePresence initial={false}>
              {!showUpgradedMeta && recipient && (
                <motion.div
                  key="recipient-row"
                  initial={reduced ? false : { opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }}
                  animate={{ opacity: 1, height: "auto", paddingTop: 8, paddingBottom: 8 }}
                  exit={reduced ? undefined : { opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }}
                  transition={rollTransition}
                  style={{ overflow: "hidden" }}
                >
                  <dt>{t("Получатель")}</dt>
                  <dd>{recipient}</dd>
                </motion.div>
              )}
            </AnimatePresence>
            <div><dt>{t("Дата")}</dt><dd>{new Date(displayDate).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" })}</dd></div>
            <AnimatePresence initial={false}>
              {(upgradeSession || (upgradedVariant && (displayUpgradedNumber ?? item.serialNumber) != null)) && (
                <motion.div
                  key="upgraded-number-row"
                  initial={reduced ? false : { opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }}
                  animate={{ opacity: 1, height: "auto", paddingTop: 8, paddingBottom: 8 }}
                  exit={reduced ? undefined : { opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }}
                  transition={rollTransition}
                  style={{ overflow: "hidden" }}
                >
                  <dt>{t("Номер")}</dt>
                  <dd>
                    {upgradeSession ? (
                      <SpinningUpgradeNumber target={upgradeSession.payload?.upgradedNumber ?? null} reduced={Boolean(reduced)} />
                    ) : (() => {
                      const shownNum = displayUpgradedNumber ?? item.serialNumber!;
                      return (
                        <span className={upgradeJustFinished && !reduced ? styles.numMetaIn : undefined}>
                          #{shownNum}
                          {shownNum <= giftIssueLimit(gift) && (
                            <span style={{ color: "var(--muted)" }}> ({t("{0} из {1}", { 0: shownNum, 1: giftIssueLimit(gift) })})</span>
                          )}
                        </span>
                      );
                    })()}
                  </dd>
                </motion.div>
              )}
            </AnimatePresence>
            <div>
              <dt>{t("Стоимость")}</dt>
              <dd>
                {showUpgradedMeta ? (
                  <GiftBalanceRoll
                    rolling={isRollingNow}
                    align="end"
                    delayMs={160}
                    before={<><GlassMoon variant="balance" size={16} />{item.price}</>}
                    after={t("Скоро...")}
                  />
                ) : <><GlassMoon variant="balance" size={16} />{item.price}</>}
              </dd>
            </div>
            <AnimatePresence initial={false}>
              {!upgradeSession && !showUpgradedMeta && isGreeting(item.greeting) && (
                <motion.div
                  key="greeting-row"
                  className={styles.greeting}
                  initial={reduced ? false : { opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }}
                  animate={{ opacity: 1, height: "auto", paddingTop: 6, paddingBottom: 6 }}
                  exit={reduced ? undefined : { opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }}
                  transition={rollTransition}
                  style={{ overflow: "hidden" }}
                >
                  <dt>{t("Подпись")}</dt>
                  <dd>{item.greeting}</dd>
                </motion.div>
              )}
            </AnimatePresence>
          </dl>
          {item.exchangedMoons && !confirming ? (
            <>
              <p className={styles.info} role="status">
                {mine
                  ? t("Вы обменяли подарок на {0}.", { 0: moonAmount(item.exchangedMoons) })
                  : recipient
                    ? t("{0} обменял подарок на {1}.", { 0: recipient, 1: moonAmount(item.exchangedMoons) })
                    : t("Получатель обменял подарок на {0}.", { 0: moonAmount(item.exchangedMoons) })}
              </p>
              <Dialog.Close className={styles.primary}>{t("ОК")}</Dialog.Close>
            </>
          ) : mine ? (
            <motion.div
              layout={!reduced}
              transition={{ layout: { duration: reduced ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] } }}
              className={styles.actions}
            >
              <AnimatePresence mode="wait" initial={false}>
                {upgradeSession ? (
                  <motion.div
                    key="upgrading-actions"
                    initial={reduced ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={reduced ? undefined : { opacity: 0 }}
                    transition={{ duration: reduced ? 0 : 0.16 }}
                  >
                    <button type="button" className={`${styles.primary} ${styles.upgradeButton}`} disabled>
                      <span>{t("Улучшаем…")}</span>
                    </button>
                  </motion.div>
                ) : !confirming ? (
                  <motion.div
                    key="default-actions"
                    initial={reduced ? false : { opacity: 0, y: 8, scale: 0.985, filter: "blur(3px)" }}
                    animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
                    exit={reduced ? undefined : { opacity: 0, y: -8, scale: 0.985, filter: "blur(3px)" }}
                    transition={{ duration: reduced ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {failed && <p className={styles.error} role="alert">{t("Не удалось изменить видимость. Попробуйте ещё раз.")}</p>}
                    {canUpgrade ? (
                      <button type="button" className={`${styles.primary} ${styles.upgradeButton}`} disabled={busy} onClick={() => { setMenuOpen(false); setConfirming("upgrade"); setFailed(false); }}>
                        <span>{t("Улучшить")}</span>
                        <span className={styles.upgradePrice}>
                          <GlassMoon variant="balance" size={15} />
                          {upgradePrice}
                        </span>
                      </button>
                    ) : (
                      <Dialog.Close className={styles.primary} disabled={busy}>{t("ОК")}</Dialog.Close>
                    )}
                    {!expired && !upgradedVariant && <button type="button" className={styles.exchangeOutline} disabled={busy} onClick={() => { setMenuOpen(false); setConfirming("exchange"); setFailed(false); }}>
                      {t("Обменять на {0}", { 0: amount })}
                    </button>}
                  </motion.div>
                ) : confirming === "upgrade" ? (
                  <motion.div
                    key="confirm-upgrade-actions"
                    initial={reduced ? false : { opacity: 0, y: 8, scale: 0.985, filter: "blur(3px)" }}
                    animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
                    exit={reduced ? undefined : { opacity: 0, y: -8, scale: 0.985, filter: "blur(3px)" }}
                    transition={{ duration: reduced ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <button type="button" className={`${styles.primary} ${styles.upgradeButton}`} disabled={busy} onClick={() => void startUpgrade()}>
                      <span>{t("Подтвердить улучшение")}</span>
                      <span className={styles.upgradePrice}>
                        <GlassMoon variant="balance" size={15} />
                        {upgradePrice}
                      </span>
                    </button>
                    <button type="button" className={styles.exchangeOutline} disabled={busy} onClick={() => { setConfirming(null); setFailed(false); }}>{t("Отмена")}</button>
                  </motion.div>
                ) : (
                  <motion.div
                    key="confirm-actions"
                    initial={reduced ? false : { opacity: 0, y: 8, scale: 0.985, filter: "blur(3px)" }}
                    animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
                    exit={reduced ? undefined : { opacity: 0, y: -8, scale: 0.985, filter: "blur(3px)" }}
                    transition={{ duration: reduced ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {failed && <p className={styles.error} role="alert">{t("Не удалось обменять подарок. Проверьте баланс и попробуйте ещё раз.")}</p>}
                    <button type="button" className={styles.primary} disabled={busy} onClick={() => void updateGift(true)}>
                      {t("Подтвердить обмен на {0}", { 0: amount })}
                    </button>
                    <button type="button" className={styles.exchangeOutline} disabled={busy} onClick={() => { setConfirming(null); setFailed(false); }}>{t("Отмена")}</button>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          ) : back ? (
            <button type="button" className={styles.primary} onClick={back}>{t("ОК")}</button>
          ) : <Dialog.Close className={styles.primary}>{t("ОК")}</Dialog.Close>}
        </div>
      </div>}
    </>
  );
}

function LoadState({ loading, retry }: { loading: boolean; retry: () => void }) {
  const t = useTranslation();
  return (
    <div role="status" className={styles.status} data-gift-loading={loading || undefined}>
      {loading ? t("Загрузка…") : (
        <>
          <p>{t("Не удалось загрузить подарки")}</p>
          <button type="button" className={styles.retry} onClick={retry}>{t("Повторить")}</button>
        </>
      )}
    </div>
  );
}

export function GiftCollection({ profile, ...saving }: Saving & { profile: GiftPeer }) {
  const t = useTranslation();
  const [selected, setSelected] = useState<GiftItem | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const position = useRef<{ top: number; tile: HTMLElement | null } | null>(null);
  useLayoutEffect(() => {
    if (selected || !position.current || !scroller.current) return;
    scroller.current.scrollTop = position.current.top;
    position.current.tile?.focus({ preventScroll: true });
    position.current = null;
  }, [selected]);
  return (
    <>
      {selected ? <GiftDetails item={selected} profileArt back={() => setSelected(null)} {...saving} /> : <GiftHeader title={t("Подарки")} />}
      <div ref={scroller} hidden={!!selected} className={styles.scroll}>
        <p className={styles.info}>{profile.displayName}</p>
        <GiftGallery profile={profile} select={item => {
          const tile = document.activeElement?.closest<HTMLElement>("[data-gift-index]") ?? null;
          position.current = { top: scroller.current?.scrollTop ?? 0, tile };
          setSelected(item);
        }} />
      </div>
    </>
  );
}

function ProfileGiftCorners({ item, anonymous, mine }: { item: GiftItem; anonymous: boolean; mine: boolean }) {
  return (
    <>
      {item.pinned && (
        <span
          className="absolute right-2 top-2 z-10 grid place-items-center rounded-full p-1"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.42)", color: "#fff" }}
        >
          <RiPushpinFill size={13} />
        </span>
      )}
      {item.serialNumber == null && <span className={`${styles.profileCorner} ${styles.profileAvatar}`} data-profile-gift-avatar data-anonymous={anonymous || undefined} aria-hidden="true">
        {anonymous ? <BsIncognito size={12} /> : item.senderAvatarUrl ? (
          <MediaAvatar className="size-full" alt="" src={item.senderAvatarUrl} autoPlay={false} />
        ) : <UserRound size={12} />}
      </span>}
      {mine && (
        <span className={`${styles.profileCorner} ${styles.profileHidden}`} data-profile-gift-hidden={item.displayed === false} aria-hidden="true">
          <EyeOff size={17} />
        </span>
      )}
    </>
  );
}

export function GiftGallery({ profile, select, inProfile = false }: { profile: GiftPeer; select: (item: GiftItem) => void; inProfile?: boolean }) {
  const t = useTranslation();
  const { viewerId } = useGifts();
  const mine = viewerId === profile.id;
  const { items, loading, failed, next, more } = useGiftPage(profile.id, { mine, viewerId });
  return (
    <div className={styles.gallery}>
        {(items.length > 0 || next) && (
          <VirtualGiftGrid items={items} inProfile={inProfile} loadNext={next && !loading && !failed ? more : undefined}
            render={(item, index) => {
                const gift = giftByKind(item.kind);
                if (!gift) return null;
                const visible = item.displayed ? t("В профиле") : t("Скрыт");
                const anonymous = item.hideSender === true || item.senderName === undefined;
                const displayTitle = item.upgradedVariant
                  ? (getGiftUpgradeModelName(gift.kind, item.upgradedVariant) ?? giftUpgradedTitle(gift.kind) ?? t(gift.title))
                  : t(gift.title);
                const label = inProfile
                  ? [displayTitle, anonymous ? t("Аноним") : item.senderName, mine ? visible : null].filter(Boolean).join(", ")
                  : mine ? [displayTitle, item.senderName, visible].filter(Boolean).join(", ") : displayTitle;
                return (
                  <GiftGridTile
                    itemIndex={index} serialNumber={item.serialNumber} upgradedNumber={item.upgradedNumber} upgradedVariant={item.upgradedVariant} backdropSeed={item.id} gift={profileGiftArt(gift)} onSelect={() => select(item)} idleMotion={inProfile}
                    removing={"removing" in item && Boolean((item as { removing?: boolean }).removing)}
                    label={label}
                  >
                    {inProfile ? <ProfileGiftCorners item={item} anonymous={anonymous} mine={mine} /> : mine && (
                      <>
                        <span className={styles.sender}>{item.senderName || t("Удалённый аккаунт")}</span>
                        <span className={styles.visibility} data-shown={!!item.displayed} title={visible}>
                          {item.displayed ? <Eye size={13} /> : <EyeOff size={13} />}
                        </span>
                      </>
                    )}
                  </GiftGridTile>
                );
            }}
          />
        )}
        {loading || failed ? <LoadState loading={loading} retry={more} /> : !next && !items.length && (
          <div className={styles.empty}>
            <div><GiftArt gift={giftByKind("box")!} /></div>
            <h3 className={styles.name}>{t("Подарков пока нет")}</h3>
            {mine && <p className={styles.info}>{t("Здесь появятся подарки, которые вам отправят в личных чатах.")}</p>}
          </div>
        )}
    </div>
  );
}

export function ReceivedGift({ giftId, ...saving }: Saving & { giftId: string; fromChat?: boolean }) {
  const t = useTranslation();
  const { viewerId } = useGifts();
  const { items, failed, loading, more } = useGiftPage(viewerId, { giftId, mine: true, viewerId });
  if (items[0]) return <GiftDetails item={items[0]} profileArt={!saving.fromChat} {...saving} />;
  return (
    <>
      <GiftHeader title={t("Подарок")} hideTitle hideClose />
      {loading || failed ? <LoadState loading={loading} retry={more} /> : <p className={styles.status}>{t("Подарок не найден")}</p>}
    </>
  );
}

export function GiftReceiptDetails({ initial, ...saving }: Saving & { initial: Extract<GiftView, { view: "receipt" }> }) {
  const { viewerId } = useGifts();
  if (initial.receipt.recipientId === viewerId) return <ReceivedGift fromChat giftId={initial.receipt.id} {...saving} />;
  return <GiftDetails item={{ ...initial.receipt, createdAt: initial.createdAt }} recipient={initial.peer?.displayName} {...saving} />;
}
