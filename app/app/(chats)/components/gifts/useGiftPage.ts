"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "@/lib/client/http";
import { GIFTS_UPDATED_EVENT } from "@/lib/client/local-updates";
import type { GiftPage } from "@/lib/gifts";

const FIRST_PAGE = 12;
const MORE_PAGE = 9;
type GiftRow = GiftPage["items"][number] & { removing?: boolean };
type Result = Omit<GiftPage, "items"> & { items: GiftRow[]; key: string; error?: { before?: string } };
type Arrival = { ownerId: string; item: GiftPage["items"][number] };
type Edit = { giftId: string; displayed: boolean; pinned?: boolean; exchangedMoons?: number | null; greeting?: string | null; upgradedNumber?: number | null; upgradedVariant?: string | null; upgradedAt?: string | null; ownerName?: string | null; ownerAvatarUrl?: string | null; ownerLink?: string; userId?: string };
const NO_ITEMS: GiftRow[] = [];
const newestFirst = (a: Arrival["item"], b: Arrival["item"]) => Number(!!b.pinned) - Number(!!a.pinned) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);

export function useGiftPage(profileId: string, { giftId, limit, mine, viewerId }: {
  giftId?: string;
  limit?: number;
  mine: boolean;
  viewerId: string;
}) {
  const key = JSON.stringify([viewerId, profileId, mine, giftId, limit]);
  const [page, setPage] = useState<Result | null>(null);
  const [loading, setLoading] = useState(true);
  const inFlight = useRef<AbortController | null>(null);
  const edits = useMemo(() => new Map<string, Edit>(), [key]);
  const arrivals = useMemo(() => new Map<string, Arrival["item"]>(), [key]);

  const load = useCallback((before?: string) => {
    if (!viewerId || !profileId || (before && inFlight.current)) return;
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setLoading(true);
    const search = new URLSearchParams({
      profileId, limit: String(before ? MORE_PAGE : giftId ? 1 : limit ?? FIRST_PAGE),
    });
    if (giftId) search.set("giftId", giftId);
    if (before) search.set("before", before);
    apiRequest<GiftPage>("/api/settings/gifts?" + search, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        const fresh = new Set(result.items.map(item => item.id));
        for (const id of fresh) arrivals.delete(id);
        setPage(prev => {
          const old = prev?.key === key ? prev : null;
          const local = !before && !giftId && !limit ? [...arrivals.values()] : [];
          const incoming = [...local, ...result.items].flatMap(item => {
            const edit = edits.get(item.id);
            return edit?.exchangedMoons && !giftId ? [] : [edit ? { ...item, ...edit } : item];
          });
          if (before && old) {
            const seen = new Set(old.items.map(item => item.id));
            return { key, items: [...old.items, ...incoming.filter(item => !seen.has(item.id))], next: result.next === before ? null : result.next };
          }
          // Receiving a new gift refreshes the head without throwing away the loaded tail.
          const overlap = old?.items.findLastIndex(item => fresh.has(item.id)) ?? -1;
          if (!limit && !giftId && result.next && old && overlap >= 0 && overlap < old.items.length - 1) {
            const kept = new Set(incoming.map(item => item.id));
            const items = [...incoming, ...old.items.slice(overlap + 1).filter(item => !kept.has(item.id))];
            return { key, items: local.length ? items.sort(newestFirst) : items, next: old.next };
          }
          return { key, items: local.length ? incoming.sort(newestFirst) : incoming, next: result.next };
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setPage(prev => ({
          ...(prev?.key === key ? prev : { key, items: NO_ITEMS, next: null }), error: { before },
        }));
      })
      .finally(() => {
        if (inFlight.current !== controller) return;
        inFlight.current = null;
        setLoading(false);
      });
  }, [arrivals, edits, giftId, key, limit, profileId, viewerId]);

  useEffect(() => {
    load();
    return () => { inFlight.current?.abort(); inFlight.current = null; };
  }, [load]);

  useEffect(() => {
    if (!mine) return;
    const removalTimers = new Map<string, ReturnType<typeof setTimeout>>();
    const refresh = (event: Event) => {
      const change = (event as CustomEvent<Edit | Arrival>).detail;
      if (change && "item" in change) {
        if (change.ownerId !== profileId || giftId || limit) return;
        const item = change.item;
        if (edits.get(item.id)?.exchangedMoons) return;
        arrivals.set(item.id, item);
        setPage(prev => prev?.key !== key || prev.items.some(row => row.id === item.id) ? prev : {
          ...prev, items: [item, ...prev.items].sort(newestFirst),
        });
        return;
      }
      if (!change?.giftId) {
        load();
        return;
      }
      if (change.userId && change.userId !== profileId) return;
      if (change.exchangedMoons && !giftId) {
        arrivals.delete(change.giftId);
        edits.set(change.giftId, { ...edits.get(change.giftId), ...change });
        setPage(prev => prev?.key === key && prev.items.some(item => item.id === change.giftId) ? {
          ...prev,
          items: prev.items.map(item => item.id === change.giftId ? { ...item, ...change, removing: true } : item),
        } : prev);
        const existing = removalTimers.get(change.giftId);
        if (existing) clearTimeout(existing);
        removalTimers.set(change.giftId, setTimeout(() => {
          removalTimers.delete(change.giftId);
          setPage(prev => prev?.key === key ? {
            ...prev, items: prev.items.filter(item => item.id !== change.giftId),
          } : prev);
        }, 460));
        return;
      }
      if (change.exchangedMoons) arrivals.delete(change.giftId);
      edits.set(change.giftId, { ...edits.get(change.giftId), ...change });
      setPage(prev => prev?.key === key ? {
        ...prev,
        items: prev.items.map(item => item.id === change.giftId ? { ...item, ...change } : item).sort(newestFirst),
      } : prev);
    };
    window.addEventListener(GIFTS_UPDATED_EVENT, refresh);
    return () => {
      window.removeEventListener(GIFTS_UPDATED_EVENT, refresh);
      removalTimers.forEach(clearTimeout);
      removalTimers.clear();
    };
  }, [arrivals, edits, giftId, key, limit, load, mine, profileId]);

  const current = page?.key === key ? page : null;
  const more = useCallback(() => {
    if (inFlight.current) return;
    if (current?.error) load(current.error.before);
    else if (current?.next) load(current.next);
  }, [current, load]);
  return {
    items: current?.items ?? NO_ITEMS,
    next: current?.next,
    loading: !!viewerId && (loading || !current),
    failed: !!current?.error,
    more,
  };
}

