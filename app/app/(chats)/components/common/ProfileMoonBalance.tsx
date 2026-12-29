"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useLanguage } from "@/components/LocaleProvider";
import { apiRequest } from "@/lib/client/http";
import { cn } from "@/lib/utils";
import { profileMoonAmount, useMoonBalance } from "@/lib/client/use-moon-balance";
import { MoonBalancePill } from "./MoonBalancePill";
import styles from "./ProfileMoonBalance.module.css";

type Presentation = { className?: string; children?: ReactNode };

// An animated exit can retain the entire previous subtree and its old props.
export const ProfileBalancePresence = createContext(true);

function MoonBalanceRow({ amount, onOpen, className, children, alignStandaloneToMusic = false }: Presentation & {
  amount: number | null;
  alignStandaloneToMusic?: boolean;
  onOpen?: (trigger?: HTMLElement) => void;
}) {
  const { locale } = useLanguage();
  const container = useRef<HTMLDivElement>(null);
  if (amount === null) return children ?? null;
  return (
    <div ref={container} data-profile-moon-balance className={cn(styles.row, alignStandaloneToMusic && !children && styles.soloInProfile, className)}>
      {children && <div className={styles.music}>{children}</div>}
      <MoonBalancePill formattedBalance={new Intl.NumberFormat(locale).format(amount)}
        onOpen={onOpen ? () => onOpen(container.current?.querySelector<HTMLButtonElement>("[data-moon-balance-pill]") ?? undefined) : undefined}
        className={styles.balance} />
    </div>
  );
}

/** A fresh read is not shared with generic profile caches or previews. */
function VisitorMoonBalance({ profileId, link, ...presentation }: Presentation & { profileId: string; link: string }) {
  const [balance, setBalance] = useState<number | null>(null);
  useEffect(() => {
    let request: AbortController | undefined;
    const clear = () => { request?.abort(); setBalance(null); };
    const refresh = () => {
      clear();
      if (document.hidden) return;
      const current = new AbortController();
      request = current;
      void apiRequest<{ id: string; publicMoonBalance?: number }>("/api/profile/" + encodeURIComponent(link) + "?includeMoonBalance=1", {
        cache: "no-store", signal: current.signal,
      }).then(result => {
        if (!current.signal.aborted && result.id === profileId) setBalance(profileMoonAmount(result.publicMoonBalance ?? null));
      }).catch(() => undefined);
    };
    const pageHidden = () => flushSync(clear);
    const restored = (event: PageTransitionEvent) => { if (event.persisted && (!request || request.signal.aborted)) refresh(); };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pagehide", pageHidden);
    window.addEventListener("pageshow", restored);
    window.addEventListener("eclipse:caches-cleared", clear);
    return () => {
      request?.abort();
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pagehide", pageHidden);
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("eclipse:caches-cleared", clear);
    };
  }, [profileId, link]);
  return <MoonBalanceRow amount={balance} {...presentation} />;
}

/** Only the authenticated owner subscribes to their private wallet. */
export function ProfileMoonBalance({ profileId, walletOwnerId, viewerId, visitorLink, publicProfileLink, onOpen, alignStandaloneToMusic, ...presentation }: Presentation & {
  profileId?: string | null;
  walletOwnerId?: string;
  viewerId?: string;
  visitorLink?: string;
  publicProfileLink?: string;
  alignStandaloneToMusic?: boolean;
  onOpen?: (trigger?: HTMLElement) => void;
}) {
  const active = useContext(ProfileBalancePresence);
  const owner = active && profileId && profileId === walletOwnerId ? walletOwnerId : undefined;
  const { balance } = useMoonBalance(Boolean(owner), owner);
  if (owner) return <MoonBalanceRow amount={profileMoonAmount(balance)} onOpen={onOpen} alignStandaloneToMusic={alignStandaloneToMusic} {...presentation} />;
  const link = publicProfileLink ?? (viewerId && profileId !== viewerId ? visitorLink : undefined);
  if (active && profileId && link) return (
    <VisitorMoonBalance key={JSON.stringify([viewerId, profileId, link])} profileId={profileId} link={link} {...presentation} />
  );
  return presentation.children ?? null;
}
