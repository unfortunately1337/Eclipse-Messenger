"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { IoMoon } from "react-icons/io5";
import { useLanguage, useTranslation } from "@/components/LocaleProvider";
import { apiRequest } from "@/lib/client/http";
import { giftFromOperation } from "@/lib/gifts";
import { PANEL_EASE } from "@/lib/client/panel-motion";
import styles from "./SettingsMoons.module.css";
import { GlassMoon } from "./GlassMoon";


export { GlassMoon } from "./GlassMoon";

type MoonView = { balance: number | null; failed: boolean };
export { useMoonBalance } from "@/lib/client/use-moon-balance";

export function useFormattedBalance(balance: number | null) {
  const { locale } = useLanguage();
  return balance === null ? "—" : new Intl.NumberFormat(locale).format(balance);
}

const creditStars = Array.from({ length: 16 }, (_, index) => {
  const angle = (index * 2.4) + .36;
  return {
    left: (20 + (index * 23) % 61) + "%",
    width: 4 + (index * 3) % 6,
    "--star-dx": Math.round(Math.cos(angle) * (37 + index % 4 * 8)) + "px",
    "--star-dy": Math.round(Math.sin(angle) * (16 + index % 3 * 2)) + "px",
    animationDelay: (90 + index * 33) + "ms",
  };
});

function WalletAmount({ balance }: { balance: number }) {
  const t = useTranslation();
  const { locale } = useLanguage();
  const reduced = useReducedMotion();
  const [roll, setRoll] = useState({ from: balance, to: balance });
  if (roll.to !== balance) setRoll({ from: roll.to, to: balance });

  const formatter = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const finalText = formatter.format(balance);
  const rising = !reduced && roll.to > roll.from;
  const previous = formatter.format(roll.from).padStart(finalText.length);
  return (
    <p key={balance} className={styles.balanceAmount} data-rising={rising || undefined}>
      <span className={styles.balanceLabel}>{t("Ваш баланс")}</span>
      <GlassMoon variant="balance" size={17} />
      <span role="status" aria-atomic="true">
        <span className="sr-only">{finalText}</span>
        <span className={styles.counter} aria-hidden="true" onAnimationEnd={event => {
          if (event.target === event.currentTarget) setRoll({ from: balance, to: balance });
        }}>
          {rising && creditStars.map((style, index) => (
            <span className={styles.creditStar} key={`star-${index}`} style={style} />
          ))}
          {rising ? Array.from(finalText, (char, index) => {
            const start = previous[index];
            if (!/\d/.test(char) || start === char) return <span key={index}>{char}</span>;
            const first = Number(start);
            const steps = (Number(char) - first + 10) % 10 || 10;
            return (
              <span className={styles.digit} key={index}>
                <span className={styles.reel} style={{ animationDelay: index * 36 + "ms" }}>
                  {Array.from({ length: steps }, (_, n) => (
                    <span key={n}>{n === 0 ? start : (first + n) % 10}</span>
                  ))}
                  <span>{char}</span>
                </span>
              </span>
            );
          }) : finalText}
        </span>
      </span>
    </p>
  );
}

type MoonFilter = "all" | "debits" | "credits";
type MoonOperation = { id: string; amount: number; reason: string | null; createdAt: string; recipientName?: string };
type MoonPage = { operations: MoonOperation[]; next: string | null };

function MoonHistory({ filter }: { filter: MoonFilter }) {
  const t = useTranslation();
  const { locale } = useLanguage();
  const [page, setPage] = useState<MoonPage>({ operations: [], next: null });
  const [request, setRequest] = useState<{ before: string | null }>({ before: null });
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const dates = useMemo(() => new Intl.DateTimeFormat(locale, {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  }), [locale]);
  const amounts = useMemo(() => new Intl.NumberFormat(locale, { signDisplay: "always" }), [locale]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ history: filter });
    if (request.before) params.set("before", request.before);
    apiRequest<MoonPage>(`/api/settings/moons?${params}`, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        setPage(current => ({
          operations: [...current.operations, ...result.operations],
          next: result.next,
        }));
        setStatus("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("failed");
      });
    return () => controller.abort();
  }, [filter, request]);

  function loadPage() {
    setStatus("loading");
    setRequest({ before: page.next });
  }

  return (
    <div className={styles.history} aria-busy={status === "loading"}>
      {page.operations.map(operation => {
        const gift = giftFromOperation(operation.reason);
        const title = operation.reason === "test_topup" ? t("Пополнение баланса") :
          operation.reason === "welcome:early-user-v1" ? t("Подарок за возвращение") :
          operation.reason?.startsWith("upgrade:") ? t("Улучшение подарка") :
          operation.reason?.startsWith("exchange:") ? t("Обмен подарка") :
          gift ? t("Подарок") :
          operation.reason === "twilight_wings" ? t("Покупка") : t(operation.amount > 0 ? "Зачисление лун" : "Списание лун");
        return (
          <div key={operation.id} className={styles.operation}>
            <div className="min-w-0">
              <strong>{title}</strong>
              {operation.recipientName && <span className="block truncate">{operation.recipientName}</span>}
              <time dateTime={operation.createdAt}>
                {dates.format(new Date(operation.createdAt))}
              </time>
            </div>
            <span className={styles.delta} data-credit={operation.amount > 0 || undefined}>
              {amounts.format(operation.amount)} <IoMoon size={14} aria-hidden="true" />
            </span>
          </div>
        );
      })}
      {status === "loading" ? <p role="status">{t("Загрузка...")}</p> : status === "failed" ? (
        <div role="status">
          <p>{t("Не удалось загрузить операции")}</p>
          <button type="button" className={styles.retry} onClick={loadPage}>{t("Повторить")}</button>
        </div>
      ) : page.next ? (
        <button type="button" className={styles.retry} onClick={loadPage}>{t("Показать ещё")}</button>
      ) : !page.operations.length && <p>{t("Операций пока нет")}</p>}
    </div>
  );
}

export function SettingsMoons({ balance, failed, retry, historyVersion, focusFromProfile }: MoonView & {
  focusFromProfile?: boolean;
  historyVersion: number;
  retry: () => void;
}) {
  const t = useTranslation();
  const wallet = useRef<HTMLElement>(null);
  useEffect(() => { if (focusFromProfile) wallet.current?.focus({ preventScroll: true }); }, [focusFromProfile]);
  const highlightId = useId();
  const reducedMotion = useReducedMotion();
  const [filter, setFilter] = useState<MoonFilter>("all");
  const { locale } = useLanguage();
  const filters = { all: locale === "ru" ? "История" : "History", debits: t("Списания"), credits: t("Зачисления") };

  return (
    <div className={styles.page}>
      <div className={styles.walletScroll}>
        <section ref={wallet} tabIndex={-1} className={styles.wallet} aria-label={t("Ваш баланс")}>
          <GlassMoon variant="hero" size={74} />
          <h3 className={styles.walletTitle}>{t("Луны Eclipse")}</h3>
          <p className={styles.walletDescription}>{t("Дарите подарки за Луны в чате или из профиля друга.")}</p>
          {balance !== null ? (
            <WalletAmount balance={balance} />
          ) : failed ? (
            <div className={styles.balanceState}>
              <p role="status">{t("Не удалось загрузить баланс")}</p>
              <button type="button" className={styles.retry} onClick={retry}>{t("Повторить")}</button>
            </div>
          ) : (
            <p role="status" className={styles.balanceState}>{t("Загрузка...")}</p>
          )}
        </section>
        <div className={styles.historyFilters} role="group" aria-label={t("История операций")}>
          {(Object.keys(filters) as MoonFilter[]).map(key => (
            <button type="button" key={key} aria-pressed={key === filter} onClick={() => setFilter(key)}>
              {key === filter && (
                <motion.span
                  aria-hidden="true"
                  className={styles.filterHighlight}
                  layoutId={highlightId}
                  transition={{ duration: reducedMotion ? 0 : .26, ease: [.22, .75, .22, 1] }}
                />
              )}
              {filters[key]}
            </button>
          ))}
        </div>
        <MoonHistory key={`${filter}-${historyVersion}`} filter={filter} />
      </div>
    </div>
  );
}
