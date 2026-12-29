"use client";

import { cacheMediaBlobUrl, getCachedMediaUrl, hasCachedMediaUrl, invalidateCachedMediaUrl } from "./media-cache";
import { getJpegPreviewAspectRatio, normalizeMediaAspectRatio, normalizeMediaPreview, type MediaPreviewDetails } from "@/lib/media-preview";
import { notifyMediaSource } from "./use-retained-media";
import { mediaTransfers, type MediaPriority } from "./media-transfers";
import { readForwardedContent } from "./message-forwarding";

const PREFIX = "#eclipse-e2e=";
const aad = new TextEncoder().encode("eclipse-media-v1");
const pending = new Map<string, Promise<void>>();
const failures = new Map<string, number>();
const scopedUrls = new Map<string, Set<string>>();
const legacyRestoredUrls = new Map<string, string>();
const downloads = new Set<AbortController>();
const retryTimers = new Map<string, ReturnType<typeof setTimeout>>();
const retryCounts = new Map<string, number>();
let generation = 0;

async function fetchAttachment(url: string, requestedGeneration: number, signal: AbortSignal) {
  for (let attempt = 0; ; attempt += 1) {
    if (signal.aborted || requestedGeneration !== generation) throw new Error("Account changed");
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    downloads.add(controller);
    let timer = setTimeout(() => controller.abort(), 45_000);
    const maximum = setTimeout(() => controller.abort(), 10 * 60_000);
    try {
      const response = await fetch(url, { credentials: "same-origin", cache: "no-store", signal: controller.signal });
      if (response.ok) {
        clearTimeout(timer);
        timer = setTimeout(() => controller.abort(), 45_000);
        const limit = 100 * 1024 * 1024 + 32;
        if (Number(response.headers.get("content-length")) > limit) throw new Error("Attachment too large");
        if (!response.body) return await response.arrayBuffer();
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let length = 0;
        try {
          for (;;) {
            const chunk = await reader.read();
            if (chunk.done) break;
            length += chunk.value.byteLength;
            if (length > limit) throw new Error("Attachment too large");
            chunks.push(chunk.value);
            // This is an inactivity deadline, not a 45-second cap on a large video.
            clearTimeout(timer);
            timer = setTimeout(() => controller.abort(), 45_000);
          }
        } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
        const bytes = new Uint8Array(length);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        return bytes.buffer;
      }
      if (attempt >= 2 || (response.status < 500 && response.status !== 429)) throw new Error("Attachment unavailable");
    } catch (error) {
      if (signal.aborted || requestedGeneration !== generation || attempt >= 2 || (error instanceof Error && ["Attachment unavailable", "Attachment too large"].includes(error.message))) throw error;
    } finally { clearTimeout(timer); clearTimeout(maximum); signal.removeEventListener("abort", abort); controller.abort(); downloads.delete(controller); }
    await new Promise(resolve => setTimeout(resolve, 250 * 2 ** attempt));
  }
}

function encode(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)); }
function decode(value: string) { return Uint8Array.from(atob(value), c => c.charCodeAt(0)); }
type Envelope = { v: 1; k: string; i: string; m: string; s: string; e: number | null; p?: string; r?: number; assetId?: string };
const envelopes = new Map<string, Envelope>();

export async function encryptMediaBlob(blob: Blob) {
  const uploadGeneration = generation;
  const rawKey = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt"]);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, await blob.arrayBuffer());
  return {
    blob: new Blob([ciphertext], { type: "application/octet-stream" }),
    protectUrl(url: string, scope: string, expiresAt?: string | null, options?: MediaPreviewDetails & { cacheOriginal?: boolean; assetId?: string }) {
      const envelope: Envelope = { v: 1, k: encode(rawKey), i: encode(iv), m: blob.type || "application/octet-stream", s: scope, e: expiresAt ? Date.parse(expiresAt) : null };
      if (options?.assetId) envelope.assetId = options.assetId;
      const preview = normalizeMediaPreview(options?.preview);
      envelope.r = normalizeMediaAspectRatio(options?.aspectRatio);
      const withPreview = preview ? url + PREFIX + encodeURIComponent(JSON.stringify({ ...envelope, p: preview })) : "";
      const protectedUrl = withPreview && withPreview.length <= 4000
        ? withPreview : url + PREFIX + encodeURIComponent(JSON.stringify(envelope));
      if (options?.cacheOriginal && uploadGeneration === generation && (envelope.e === null || envelope.e > Date.now())) {
        const urls = scopedUrls.get(scope) ?? new Set<string>(); urls.add(protectedUrl); scopedUrls.set(scope, urls);
        cacheMediaBlobUrl(protectedUrl, URL.createObjectURL(blob), blob.size, blob.type);
      }
      return protectedUrl;
    },
  };
}

function readEnvelope(src: string): Envelope | null {
  const cached = envelopes.get(src);
  if (cached) return cached;
  const index = src.indexOf(PREFIX);
  if (index < 0) return null;
  const path = src.slice(0, index);
  if (!path.startsWith("/media/") || path.startsWith("//") || src.length > 4000) throw new Error("Invalid encrypted attachment");
  const data = JSON.parse(decodeURIComponent(src.slice(index + PREFIX.length))) as Envelope;
  if (data.v !== 1 || decode(data.k).length !== 32 || decode(data.i).length !== 12 || typeof data.m !== "string" || typeof data.s !== "string" || (data.e !== null && (typeof data.e !== "number" || !Number.isFinite(data.e)))) throw new Error("Invalid encrypted attachment");
  // Never create an executable document from a decrypted attachment.
  if (!/^(image\/(jpeg|png|webp|gif|bmp|avif|heic|heif)|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+)(;.*)?$/i.test(data.m)) data.m = "application/octet-stream";
  if (envelopes.size >= 512) envelopes.delete(envelopes.keys().next().value!);
  envelopes.set(src, data);
  return data;
}

function getEncryptedMediaDetails(src: string): MediaPreviewDetails {
  try {
    const envelope = readEnvelope(src);
    if (envelope && (envelope.e === null || envelope.e > Date.now())) {
      const preview = normalizeMediaPreview(envelope.p);
      return { preview, aspectRatio: normalizeMediaAspectRatio(envelope.r) ?? getJpegPreviewAspectRatio(preview) };
    }
  } catch {
    // Treat malformed or expired attachment previews as absent.
  }
  return {};
}

export function getEncryptedMediaPreview(src: string): string | undefined {
  return getEncryptedMediaDetails(src).preview;
}

export function getEncryptedMediaExpiresAt(src: string): number | undefined {
  try { return readEnvelope(src)?.e ?? undefined; } catch { return undefined; }
}

function resolveMediaUrl(src: string, download: boolean, priority?: MediaPriority): string {
  if (!src.includes(PREFIX)) return getCachedMediaUrl(legacyRestoredUrls.get(src) ?? src);
  let envelope: Envelope;
  try { envelope = readEnvelope(src)!; } catch { return ""; }
  if (envelope.e !== null && envelope.e <= Date.now()) { invalidateCachedMediaUrl(src); return ""; }
  const scopeUrls = scopedUrls.get(envelope.s) ?? new Set<string>();
  scopeUrls.add(src); scopedUrls.set(envelope.s, scopeUrls);
  if (hasCachedMediaUrl(src)) return getCachedMediaUrl(src);
  if (!download) return "";
  const transferPriority = priority ?? (envelope.m.startsWith("image/") ? "image" : "background");
  mediaTransfers.promote(src, transferPriority);
  if (!pending.has(src) && Date.now() - (failures.get(src) ?? 0) > 15_000) {
    const currentGeneration = generation;
    const run = mediaTransfers.schedule(src, async signal => {
      const bytes = await fetchAttachment(src.slice(0, src.indexOf(PREFIX)), currentGeneration, signal);
      const key = await crypto.subtle.importKey("raw", decode(envelope.k), "AES-GCM", false, ["decrypt"]);
      const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(envelope.i), additionalData: aad }, key, bytes);
      if (signal.aborted || currentGeneration !== generation || (envelope.e !== null && envelope.e <= Date.now())) return;
      const url = URL.createObjectURL(new Blob([plaintext], { type: envelope.m }));
      cacheMediaBlobUrl(src, url, plaintext.byteLength, envelope.m);
      retryCounts.delete(src);
      notifyMediaSource(src);
    }, transferPriority, envelope.m.startsWith("video/")).catch(error => {
      if (currentGeneration !== generation || error?.name === "AbortError") return;
      failures.set(src, Date.now());
      // Recover a failed download even when nothing else causes React to rerender.
      const count = retryCounts.get(src) ?? 0;
      if (count < 1 && !retryTimers.has(src)) {
        retryCounts.set(src, count + 1);
        retryTimers.set(src, setTimeout(() => {
          retryTimers.delete(src);
          if (currentGeneration !== generation || hasCachedMediaUrl(src)) return;
          failures.delete(src);
          resolveMediaUrl(src, true, transferPriority);
        }, 15_100));
      }
    }).finally(() => { if (pending.get(src) === run) pending.delete(src); });
    pending.set(src, run);
  }
  return "";
}

export function resolveEncryptedMediaUrl(src: string): string {
  return resolveMediaUrl(src, true, "interactive");
}

export function prefetchEncryptedMediaUrl(src: string): string { return resolveMediaUrl(src, true); }
export function peekEncryptedMediaUrl(src: string): string { return resolveMediaUrl(src, false); }

export function clearEncryptedMedia(scope?: string) {
  generation += 1;
  mediaTransfers.cancelWhere(key => key.includes(PREFIX));
  envelopes.clear();
  downloads.forEach(controller => controller.abort());
  downloads.clear();
  retryTimers.forEach(timer => clearTimeout(timer)); retryTimers.clear(); retryCounts.clear();
  pending.clear();
  if (scope) {
    for (const src of scopedUrls.get(scope) ?? []) invalidateCachedMediaUrl(src);
    scopedUrls.delete(scope);
  } else {
    for (const urls of scopedUrls.values()) for (const src of urls) invalidateCachedMediaUrl(src);
    scopedUrls.clear();
    legacyRestoredUrls.clear();
  }
  failures.clear();
}

export function markLegacyMediaRestored(src: string) {
  if (legacyRestoredUrls.has(src)) return;
  legacyRestoredUrls.set(src, `${src}${src.includes("?") ? "&" : "?"}acl=restored`);
  notifyMediaSource(src);
}

export function collectLegacyMediaUrls(text: string): string[] {
  return collectMessageMediaUrls(text).filter(value => !value.includes(PREFIX));
}

export function collectMessageMediaUrls(text: string): string[] {
  text = readForwardedContent(text)?.content ?? text;
  if (!text.startsWith("__eclipse_media__:")) return [];
  try {
    const payload = JSON.parse(text.slice("__eclipse_media__:".length));
    const values = [payload.src, payload.url, payload.coverUrl, ...(Array.isArray(payload.items) ? payload.items.map((item: { src?: string }) => item.src) : [])];
    return [...new Set(values.filter((value): value is string => typeof value === "string" && value.startsWith("/media/")))];
  } catch { return []; }
}

// Only opaque upload IDs go alongside the encrypted POST. The URL fragment
// (including the key, IV and thumbnail) stays inside the encrypted body.
export function messageMediaIds(text: string) {
  const ids = new Set<string>();
  for (const src of collectMessageMediaUrls(text)) {
    try {
      const id = readEnvelope(src)?.assetId;
      if (typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id)) ids.add(id);
    } catch { /* Older or malformed media do not carry a trusted upload ID. */ }
  }
  return [...ids];
}

export function forgetMessageMedia(texts: Iterable<string>) {
  const removed = new Set<string>();
  for (const text of texts) {
    for (const src of collectMessageMediaUrls(text)) removed.add(src);
  }
  if (!removed.size) return;
  mediaTransfers.cancelWhere(key => removed.has(key));
  for (const src of removed) {
    clearTimeout(retryTimers.get(src));
    retryTimers.delete(src);
    retryCounts.delete(src);
    failures.delete(src);
    pending.delete(src);
    envelopes.delete(src);
    const restored = legacyRestoredUrls.get(src);
    if (restored) invalidateCachedMediaUrl(restored);
    legacyRestoredUrls.delete(src);
    invalidateCachedMediaUrl(src);
  }
  for (const [scope, urls] of scopedUrls) {
    for (const src of removed) urls.delete(src);
    if (!urls.size) scopedUrls.delete(scope);
  }
}

// Only display copies are rewritten. The original message remains portable and editable.
export function resolveMessageMedia<T extends { kind: string }>(parsed: T, download = true): T {
  if (parsed.kind === "poll") return parsed; // Keep original URLs for the viewer. Thumbnails load separately.
  const value = parsed as T & { src?: string; url?: string; coverUrl?: string; items?: Array<{ src: string }> };
  return { ...value,
    ...(typeof value.src === "string" ? {
      src: resolveMediaUrl(value.src, download),
      ...(value.kind === "image" || value.kind === "video" ? getEncryptedMediaDetails(value.src) : {}),
    } : {}),
    ...(typeof value.url === "string" ? { url: resolveMediaUrl(value.url, download) } : {}),
    ...(typeof value.coverUrl === "string" ? { coverUrl: resolveMediaUrl(value.coverUrl, download) } : {}),
    ...(value.items ? { items: value.items.map(item => ({ ...item, src: resolveMediaUrl(item.src, download), preview: getEncryptedMediaPreview(item.src) })) } : {}),
  };
}

// Await decryption before copying an attachment into another conversation.
export async function loadEncryptedMediaBlob(src: string): Promise<Blob> {
  let url = resolveEncryptedMediaUrl(src);
  if (!url) { await pending.get(src); url = resolveEncryptedMediaUrl(src); }
  if (!url) throw new Error("Не удалось загрузить вложение для пересылки");
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) throw new Error("Не удалось загрузить вложение для пересылки");
  return response.blob();
}
