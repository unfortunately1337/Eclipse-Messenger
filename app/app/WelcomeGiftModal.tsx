"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/LocaleProvider";
import { showAppToast } from "@/lib/client/app-toast";
import { ApiRequestError, apiRequest } from "@/lib/client/http";
import { GIFTS_UPDATED_EVENT, MOONS_UPDATED_EVENT } from "@/lib/client/local-updates";
import { confirmMoonWallet } from "@/lib/client/use-moon-balance";
import { readMoonWalletSnapshot, type MoonWalletSnapshot } from "@/lib/moon-wallet-live";
import { giftByKind } from "@/lib/gifts";
import { GiftArt } from "./(chats)/components/gifts/GiftArt";
import { GlassMoon } from "./(chats)/components/common/GlassMoon";
import styles from "./WelcomeGiftModal.module.css";

const cookie = giftByKind("ginger-cookie")!;

export function WelcomeGiftModal({ userId }: { userId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const lock = useRef(false);
  const [visible, setVisible] = useState(true);
  const [closing, setClosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const english = useLanguage().locale === "en";

  useEffect(() => {
    if (!visible || !dialog.current) return;
    const node = dialog.current;
    if (!node.open) node.showModal();
    node.querySelector("h2")?.focus({ preventScroll: true });
    return () => {
      if (node.open) node.close();
    };
  }, [visible]);

  useEffect(() => {
    if (!closing) return;
    const node = dialog.current;
    if (!node) return;
    const animations = node.getAnimations().filter(animation =>
      (animation.effect as KeyframeEffect | null)?.target === node);
    let active = true;
    void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      if (active) setVisible(false);
    });
    return () => { active = false; };
  }, [closing]);

  async function claim() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<{
        claimed: true;
        moonsCredited: number;
        giftCount: number;
        giftIds: string[];
        wallet?: MoonWalletSnapshot;
      }>("/api/settings/gifts/welcome", {
        method: "POST",
        body: "{}",
        timeoutMs: 12000,
      });
      const wallet = readMoonWalletSnapshot(result.wallet, userId);
      if (wallet) confirmMoonWallet(userId, wallet);
      else window.dispatchEvent(new Event(MOONS_UPDATED_EVENT));
      window.dispatchEvent(new Event(GIFTS_UPDATED_EVENT));
      setClosing(true);
      showAppToast({
        type: "success",
        title: english
          ? `Received: ×${result.giftCount} Gift and ${result.moonsCredited} Moons`
          : `Получено: ×${result.giftCount} Подарок и ${result.moonsCredited} Лун`,
      });
    } catch (err) {
      if (err instanceof ApiRequestError && (err.status === 403 || err.status === 409)) {
        const code = err.details && typeof err.details === "object" && "code" in err.details ? String(err.details.code) : "";
        setClosing(true);
        if (code === "SOLD_OUT") {
          showAppToast({ type: "error", title: english ? "Gift is sold out" : "Подарок закончился" });
        } else if (code === "NOT_ELIGIBLE") {
          showAppToast({ type: "error", title: english ? "Unavailable for this account" : "Недоступно для этого аккаунта" });
        }
        return;
      }
      setError(
        err instanceof ApiRequestError
          ? err.message
          : english ? "Could not claim gift. Please try again." : "Не удалось забрать подарок. Попробуйте ещё раз.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!visible) return null;

  return (
    <dialog
      ref={dialog}
      className={styles.card}
      aria-labelledby="welcome-gift-title"
      data-closing={closing || undefined}
      onCancel={event => event.preventDefault()}
    >
      <div className={styles.snow} aria-hidden="true">
        {Array.from({ length: 22 }, (_, i) => (
          <span key={i} style={{
            left: ((i * 61.8 + 4) % 100) + "%",
            animationDuration: (9 + i * 7 % 11) + "s",
            animationDelay: -(i * 3.71) + "s",
          }} />
        ))}
      </div>
      <div className={styles.content}>
        <div className={styles.scene} aria-hidden="true">
          <div className={styles.cookie}><GiftArt gift={cookie} /></div>
          <span className={styles.count}>×3</span>
        </div>
        <h2 tabIndex={-1} id="welcome-gift-title">{english ? "A gift for you!" : "Вам подарок!"}</h2>
        <p>{english ? "Welcome back to Eclipse! Thanks for being with us." : "С возвращением в Eclipse! Спасибо, что остались с нами."}</p>
        <h3 className={styles.label}>{english ? "WHAT YOU WILL RECEIVE:" : "ЧТО ВЫ ПОЛУЧИТЕ:"}</h3>
        <div className={styles.rewards}>
          <div><i className={styles.small} aria-hidden="true" />{english ? "×3 Gift" : "×3 Подарок"}</div>
          <div><GlassMoon size={24} />{english ? "500 Moons" : "500 Лун"}</div>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <button type="button" className={styles.ok} disabled={busy || closing} onClick={() => void claim()}>
          {busy ? (english ? "Claiming…" : "Получаем…") : (english ? "Claim" : "Забрать")}
        </button>
      </div>
    </dialog>
  );
}
