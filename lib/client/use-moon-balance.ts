"use client";

import { useCallback, useSyncExternalStore } from "react";
import { apiRequest } from "./http";
import { MOONS_UPDATED_EVENT } from "./local-updates";
import { acquireRealtime } from "./realtime/connection";
import { compareMoonWalletRevision, readMoonWalletSnapshot, type MoonWalletSnapshot } from "@/lib/moon-wallet-live";

type MoonView = { balance: number | null; failed: boolean; historyVersion: number };
type Entry = {
  owner: string; snapshot: MoonView; listeners: Set<() => void>;
  inFlight?: AbortController; generation: number; scheduled: boolean;
  revision?: string; realtime: ReturnType<typeof acquireRealtime>;
};
const empty: MoonView = { balance: null, failed: false, historyVersion: 0 };
const entries = new Map<string, Entry>();

function publish(entry: Entry, snapshot: MoonView) {
  entry.snapshot = snapshot;
  entry.listeners.forEach(notify => notify());
}

function currentOwner(owner: string) {
  try {
    const active = localStorage.getItem("eclipse:active-user-id");
    return !active || active === owner;
  } catch { return true; }
}

/** Apply only a committed, owner-scoped balance; never compute it from a delta. */
export function confirmMoonWallet(owner: string, value: unknown) {
  const snapshot = readMoonWalletSnapshot(value, owner);
  const entry = entries.get(owner);
  if (!snapshot || !entry || !currentOwner(owner)) return;
  const order = compareMoonWalletRevision(snapshot.revision, entry.revision);
  if (order < 0 || (order === 0 && entry.snapshot.balance !== null)) return;
  entry.revision = snapshot.revision;
  publish(entry, { balance: snapshot.balance, failed: false, historyVersion: entry.snapshot.historyVersion + 1 });
}

function schedule(entry: Entry) {
  if (entry.scheduled || entry.inFlight || !entry.listeners.size) return;
  entry.scheduled = true;
  queueMicrotask(() => {
    entry.scheduled = false;
    if (entry.inFlight || !entry.listeners.size) return;
    const generation = entry.generation;
    const request = new AbortController();
    entry.inFlight = request;
    void apiRequest<MoonWalletSnapshot>("/api/settings/moons", { signal: request.signal })
      .then(snapshot => {
        if (request.signal.aborted || generation !== entry.generation || !currentOwner(entry.owner)) return;
        const confirmed = readMoonWalletSnapshot(snapshot, entry.owner);
        if (confirmed) {
          confirmMoonWallet(entry.owner, confirmed);
        } else if (snapshot.userId === entry.owner && entry.revision === undefined && Number.isSafeInteger(snapshot.balance)) {
          // A cached older app server may not yet send a ledger version.
          publish(entry, { balance: snapshot.balance, failed: false, historyVersion: entry.snapshot.historyVersion + 1 });
        } else if (entry.snapshot.balance === null) {
          publish(entry, { ...entry.snapshot, failed: true });
        }
      })
      .catch(() => {
        if (!request.signal.aborted && generation === entry.generation && entry.snapshot.balance === null) {
          publish(entry, { ...entry.snapshot, failed: true });
        }
      })
      .finally(() => {
        if (entry.inFlight === request) entry.inFlight = undefined;
        if (entry.generation !== generation) schedule(entry);
      });
  });
}

function invalidate(entry: Entry, clear = false) {
  entry.generation++;
  if (clear) publish(entry, { ...empty, historyVersion: entry.snapshot.historyVersion });
  schedule(entry);
}

function refreshBalances() {
  for (const entry of entries.values()) invalidate(entry);
}
function accountChanged(event: StorageEvent) {
  if (event.key === "eclipse:active-user-id") {
    for (const entry of entries.values()) invalidate(entry, true);
  }
}

function subscribeBalance(owner: string, notify: () => void) {
  let existing = entries.get(owner);
  if (!existing) {
    const realtime = acquireRealtime(owner);
    existing = { owner, snapshot: empty, generation: 0, scheduled: false, listeners: new Set(), realtime };
    entries.set(owner, existing);
    const entry = existing;
    const commit = (raw: unknown) => {
      if (raw && typeof raw === "object" && "wallet" in raw) confirmMoonWallet(owner, raw.wallet);
    };
    realtime.bind("message:new", commit);
    realtime.bind("gifts:changed", commit);
    realtime.bind("resync", () => { if (currentOwner(owner)) invalidate(entry); });
  }
  const entry = existing;
  window.addEventListener(MOONS_UPDATED_EVENT, refreshBalances);
  window.addEventListener("storage", accountChanged);
  entry.listeners.add(notify);
  if (entry.snapshot === empty) schedule(entry);
  return () => {
    entry.listeners.delete(notify);
    if (entry.listeners.size) return;
    entry.inFlight?.abort();
    entry.realtime.disconnect();
    entries.delete(owner);
    if (!entries.size) {
      window.removeEventListener(MOONS_UPDATED_EVENT, refreshBalances);
      window.removeEventListener("storage", accountChanged);
    }
  };
}

/** One private wallet read per account, shared by every currently mounted consumer. */
export function useMoonBalance(enabled: boolean, userId?: string, _viewingWallet?: boolean) {
  const owner = enabled ? userId : undefined;
  const subscribe = useCallback((notify: () => void) => owner ? subscribeBalance(owner, notify) : () => {}, [owner]);
  const read = useCallback(() => owner ? entries.get(owner)?.snapshot ?? empty : empty, [owner]);
  const current = useSyncExternalStore(subscribe, read, () => empty);
  const retry = useCallback(() => {
    const entry = owner ? entries.get(owner) : undefined;
    if (entry) invalidate(entry, true);
  }, [owner]);
  return { ...current, retry };
}

/** Require both the live account and the independently requested profile to be ours. */
export function ownsProfileWalletView(owner: string | undefined, self: { id: string; link: string; secondaryLinks?: string[] } | null,
  target: { kind: string; link: string } | null) {
  if (!owner || self?.id !== owner || target?.kind !== "direct") return undefined;
  return matchesMoonProfileTarget(self, target.link) ? owner : undefined;
}

export function profileMoonAmount(balance: number | null) {
  return typeof balance === "number" && Number.isSafeInteger(balance) && balance > 0 ? balance : null;
}

function matchesMoonProfileTarget(profile: { link: string; secondaryLinks?: string[] }, link: string) {
  const normalize = (value: string) => value.trim().replace(/^@+/, "").toLowerCase();
  const requested = normalize(link);
  return Boolean(requested && [profile.link, ...(profile.secondaryLinks ?? [])].some(value => normalize(value) === requested));
}

/** Never ask about a stale profile, our own account, or an account-switch frame. */
export function moonVisitorLink(viewer: string | undefined, profile: { id: string; link: string; secondaryLinks?: string[] } | null,
  target: { kind: string; link: string } | null) {
  if (!viewer || !profile?.id || viewer === profile.id || target?.kind !== "direct") return undefined;
  return matchesMoonProfileTarget(profile, target.link) ? target.link : undefined;
}
