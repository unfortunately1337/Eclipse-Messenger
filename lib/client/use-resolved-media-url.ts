"use client";

import { useCallback, useSyncExternalStore } from "react";
import { getEncryptedMediaExpiresAt, peekEncryptedMediaUrl, prefetchEncryptedMediaUrl, resolveEncryptedMediaUrl } from "./media-crypto";
import { subscribeRetainedMedia } from "./use-retained-media";

const EXPIRED = "expired-encrypted-media";

/** Subscribe to one original identity, never the entire chat's media activity. */
export function useResolvedMedia(src: string, enabled = true, interactive = false) {
  const snapshot = useCallback(() => {
    const url = src ? peekEncryptedMediaUrl(src) : "";
    const expiresAt = getEncryptedMediaExpiresAt(src);
    return expiresAt !== undefined && expiresAt <= Date.now() ? EXPIRED : url;
  }, [src]);
  const subscribe = useCallback((notify: () => void) => {
    const stop = subscribeRetainedMedia(src, notify);
    if (enabled && src) (interactive ? resolveEncryptedMediaUrl : prefetchEncryptedMediaUrl)(src);
    const expiresAt = getEncryptedMediaExpiresAt(src);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expire = () => {
      if (expiresAt === undefined) return;
      if (expiresAt <= Date.now()) notify();
      else timer = setTimeout(expire, Math.min(2147483647, expiresAt - Date.now()));
    };
    if (expiresAt !== undefined && expiresAt > Date.now()) expire();
    return () => { stop(); clearTimeout(timer); };
  }, [src, enabled, interactive]);
  const value = useSyncExternalStore(subscribe, snapshot, () => "");
  return { url: value === EXPIRED ? "" : value, expired: value === EXPIRED };
}

export function useResolvedMediaUrl(src: string, enabled = true, interactive = false) {
  return useResolvedMedia(src, enabled, interactive).url;
}
