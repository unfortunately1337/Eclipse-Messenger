"use client";

import { getCachedMediaUrl, getMediaBlobCacheEntries, getMediaBlobCacheGeneration, invalidateCachedMediaUrl } from "./media-cache";

export const CACHE_CATEGORIES = ["other", "video", "stickers", "photos", "audio"] as const;
export type CacheCategory = typeof CACHE_CATEGORIES[number];
export type CacheEntry = { category: CacheCategory; bytes: number; source: "media" | "local" | "session" | "cache"; key: string; value?: string; cacheName?: string };
export type CacheUsage = { entries: CacheEntry[]; generation: number };

export function cacheCategory(src: string, mime = ""): CacheCategory {
  if (/\/(stickers|tgs|emoji-picker|emoji)\//i.test(src)) return "stickers";
  try { mime ||= JSON.parse(decodeURIComponent(src.split("#eclipse-e2e=")[1] ?? "{}")).m ?? ""; } catch {}
  if (mime.startsWith("video/") || /\.(mp4|webm|mov|m4v)([?#]|$)/i.test(src)) return "video";
  if (mime.startsWith("audio/") || /\.(mp3|ogg|wav|m4a|flac)([?#]|$)/i.test(src)) return "audio";
  if (mime.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif|heic|svg)([?#]|$)/i.test(src)) return "photos";
  return "other";
}

function clearableCache(name: string) {
  return /^eclipse[-:]/i.test(name) && !/(auth|e2e|language|locale|call-notifications)/i.test(name);
}
function clearableStorageKey(key: string) {
  // Keys, drafts, failed outgoing messages, preferences and secret chats are never cache.
  return /^eclipse:cache:(chat-list|story-feed|self-profile|profile|conv):/.test(key);
}

async function responseBytes(response: Response) {
  if (!response.body) return 0;
  const reader = response.body.getReader();
  let bytes = 0;
  try { for (;;) { const next = await reader.read(); if (next.done) return bytes; bytes += next.value.byteLength; } }
  finally { reader.releaseLock(); }
}

/** Count only managed, clearable copies. Browser quota usage also includes private keys. */
export async function readLocalCacheUsage(): Promise<CacheUsage> {
  const generation = getMediaBlobCacheGeneration();
  const entries: CacheEntry[] = [];
  for (const item of getMediaBlobCacheEntries()) {
    let { bytes, contentType } = item;
    if (!bytes && item.url.startsWith("blob:")) {
      try {
        const response = await fetch(item.url);
        bytes = Number(response.headers.get("content-length")) || 0;
        contentType ||= response.headers.get("content-type") ?? "";
        await response.body?.cancel();
      } catch { /* Revoked media is no longer retained. */ }
    }
    if (bytes > 0) entries.push({ source: "media", key: item.src, value: item.url, bytes, category: cacheCategory(item.src, contentType) });
  }
  for (const source of ["local", "session"] as const) {
    try {
      const storage = source === "local" ? window.localStorage : window.sessionStorage;
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (!key || !clearableStorageKey(key)) continue;
        const value = storage.getItem(key);
        if (value !== null) entries.push({ source, key, value, category: "other", bytes: (key.length + value.length) * 2 });
      }
    } catch { /* Storage may be unavailable in private browsing. */ }
  }
  if (typeof caches !== "undefined") {
    for (const name of await caches.keys()) {
      if (!clearableCache(name)) continue;
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const response = await cache.match(request);
        if (!response || response.type === "opaque") continue;
        const category = cacheCategory(request.url, response.headers.get("content-type") ?? "");
        entries.push({ source: "cache", cacheName: name, key: request.url, category, bytes: await responseBytes(response) });
      }
    }
  }
  if (generation !== getMediaBlobCacheGeneration()) throw new Error("Cache scope changed");
  return { entries, generation };
}

export function cacheBreakdown(entries: CacheEntry[]) {
  const rows = CACHE_CATEGORIES.map(id => ({ id, bytes: entries.filter(entry => entry.category === id).reduce((sum, entry) => sum + entry.bytes, 0), percent: 0 }));
  const total = rows.reduce((sum, row) => sum + row.bytes, 0);
  if (total > 0) {
    const tenths = rows.map(row => row.bytes / total * 1000);
    const rounded = tenths.map(Math.floor);
    const order = tenths.map((value, index) => ({ index, fraction: value - rounded[index] })).sort((a, b) => b.fraction - a.fraction);
    for (let n = 1000 - rounded.reduce((sum, value) => sum + value, 0), i = 0; i < n; i++) rounded[order[i].index]++;
    rows.forEach((row, index) => { row.percent = rounded[index] / 10; });
  }
  return rows;
}

export function formatCacheBytes(bytes: number, locale = "en") {
  const units = locale === "ru" ? ["Б", "КБ", "МБ", "ГБ"] : ["B", "KB", "MB", "GB"];
  const safe = Math.max(0, bytes), unit = safe ? Math.max(0, Math.min(3, Math.floor(Math.log(safe) / Math.log(1024)))) : 0;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: unit ? 1 : 0 }).format(safe / 1024 ** unit)} ${units[unit]}`;
}

/** Delete exactly the selected measured entries; never clear entire databases or caches. */
export async function clearLocalCacheUsage(usage: CacheUsage, selected: Set<CacheCategory>) {
  let freed = 0;
  for (const entry of usage.entries) {
    if (usage.generation !== getMediaBlobCacheGeneration()) throw new Error("Cache scope changed");
    if (!selected.has(entry.category)) continue;
    if (entry.source === "media") {
      if (getCachedMediaUrl(entry.key) !== entry.value) continue;
      invalidateCachedMediaUrl(entry.key);
    } else if (entry.source === "cache") {
      if (!clearableCache(entry.cacheName ?? "")) continue;
      if (!await (await caches.open(entry.cacheName!)).delete(entry.key)) continue;
    } else {
      if (!clearableStorageKey(entry.key)) continue;
      const storage = entry.source === "local" ? window.localStorage : window.sessionStorage;
      if (storage.getItem(entry.key) !== entry.value) continue;
      storage.removeItem(entry.key);
    }
    freed += entry.bytes;
  }
  return freed;
}
