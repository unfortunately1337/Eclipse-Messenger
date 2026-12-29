"use client";

import { useCallback, useSyncExternalStore } from "react";
import { cacheMediaBlobUrl, getCachedMediaUrl, getMediaBlobCacheGeneration } from "./media-cache";
import { mediaTransfers } from "./media-transfers";

const pending = new Map<string, Promise<void>>();
const failed = new Map<string, number>();
const subscribers = new Map<string, Set<() => void>>();
const sourceVersions = new Map<string, number>();
export function notifyMediaSource(src: string) {
  if (subscribers.has(src)) sourceVersions.set(src, (sourceVersions.get(src) ?? 0) + 1);
  subscribers.get(src)?.forEach(notify => notify());
}
export function mediaSourceSnapshot(sources: readonly string[]) {
  return sources.map(src => `${getCachedMediaUrl(src) !== src ? 1 : 0}:${sourceVersions.get(src) ?? 0}`).join("|");
}
function onCacheCleared() {
  failed.clear();
  sourceVersions.clear();
  for (const callbacks of subscribers.values()) callbacks.forEach(notify => notify());
}

/** A completed avatar must not invalidate every message and profile on screen. */
export function subscribeRetainedMedia(src: string, notify: () => void) {
  if (!src) return () => {};
  if (!subscribers.size) window.addEventListener("eclipse:media-cache-cleared", onCacheCleared);
  const callbacks = subscribers.get(src) ?? new Set<() => void>();
  callbacks.add(notify);
  subscribers.set(src, callbacks);
  return () => {
    callbacks.delete(notify);
    if (!callbacks.size) { subscribers.delete(src); sourceVersions.delete(src); }
    if (!subscribers.size) window.removeEventListener("eclipse:media-cache-cleared", onCacheCleared);
  };
}
const MAX_BYTES = 32 * 1024 * 1024;
const localMedia = (src: string) => !src.includes("#eclipse-e2e=") && (src.startsWith("/media/") || src.startsWith("/uploads/"));

/** Fetch once into the same account-scoped, bounded cache used by attachments. */
export function retainMediaUrl(src: string): Promise<void> {
  if (!localMedia(src) || getCachedMediaUrl(src) !== src) return Promise.resolve();
  const running = pending.get(src);
  if (running) return running;
  const generation = getMediaBlobCacheGeneration();
  const forget = () => { if (pending.get(src) === run) pending.delete(src); };
  window.addEventListener("eclipse:media-cache-cleared", forget);
  const run = mediaTransfers.schedule(`retained:${src}`, async signal => {
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, 45_000);
    try {
      if (signal.aborted || generation !== getMediaBlobCacheGeneration()) return;
      const response = await fetch(src, { credentials: "same-origin", cache: "no-store", signal: controller.signal });
      if (!response.ok || !/^(image|video)\//.test(response.headers.get("content-type") ?? "")) {
        await response.body?.cancel();
        throw new Error("Unavailable media");
      }
      if (Number(response.headers.get("content-length")) > MAX_BYTES) {
        await response.body?.cancel();
        throw new Error("Use streaming for large media");
      }
      const reader = response.body?.getReader();
      if (!reader) throw new Error("Empty media");
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let size = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > MAX_BYTES) throw new Error("Use streaming for large media");
          chunks.push(new Uint8Array(value));
        }
      } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
      if (signal.aborted || generation !== getMediaBlobCacheGeneration()) return;
      const blob = new Blob(chunks, { type: response.headers.get("content-type") ?? "" });
      cacheMediaBlobUrl(src, URL.createObjectURL(blob), blob.size, blob.type);
      failed.delete(src);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      controller.abort();
    }
  }).catch(error => {
      // A failed/large file can still use the browser's normal image/video path.
      if (error?.name !== "AbortError" && generation === getMediaBlobCacheGeneration()) failed.set(src, generation);
  }).finally(() => {
      window.removeEventListener("eclipse:media-cache-cleared", forget);
      if (pending.get(src) === run) pending.delete(src);
      if (generation === getMediaBlobCacheGeneration()) notifyMediaSource(src);
  });
  pending.set(src, run);
  return run;
}

export function useRetainedMediaUrl(src?: string | null, enabled = true) {
  const source = src ?? "";
  const snapshot = useCallback(() => {
    const cached = getCachedMediaUrl(source);
    if (cached !== source || !localMedia(source)) return cached;
    return failed.get(source) === getMediaBlobCacheGeneration() ? source : "";
  }, [source]);
  const subscribe = useCallback((notify: () => void) => {
    const unsubscribe = subscribeRetainedMedia(source, notify);
    if (enabled) void retainMediaUrl(source);
    return unsubscribe;
  }, [source, enabled]);
  return useSyncExternalStore(subscribe, snapshot, () => localMedia(source) ? "" : source);
}
