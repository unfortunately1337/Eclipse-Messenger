"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { resolveMessageMedia } from "./media-crypto";
import { mediaSourceSnapshot, subscribeRetainedMedia } from "./use-retained-media";

/** Only rows that display a completed attachment need to render again. */
export function useMessageMedia<T extends { kind: string }>(parsed: T, enabled = true): T {
  const sources = useMemo(() => {
    const media = parsed as T & { src?: string; url?: string; coverUrl?: string; items?: { src: string }[] };
    return [...new Set([media.src, media.url, media.coverUrl, ...(media.items?.map(item => item.src) ?? [])]
      .filter((src): src is string => Boolean(src)))];
  }, [parsed]);
  const subscribe = useCallback((notify: () => void) => {
    const stops = sources.map(src => subscribeRetainedMedia(src, notify));
    return () => stops.forEach(stop => stop());
  }, [sources]);
  const snapshot = useCallback(() => mediaSourceSnapshot(sources), [sources]);
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return resolveMessageMedia(parsed, enabled);
}
