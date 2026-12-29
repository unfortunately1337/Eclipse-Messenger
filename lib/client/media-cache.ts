/**
 * Client-side media cache for instant local rendering.
 * Maps remote media URLs (/media/...) to local blob URLs (blob:...)
 * created when sending photos and videos, eliminating redundant network fetches,
 * flickers, and loaders for the sender.
 */

import { normalizeMediaAspectRatio, type MediaPreviewDetails } from "@/lib/media-preview";
import { mediaTransfers } from "./media-transfers";

const MAX_CACHED_ITEMS = 256;
const MAX_CACHED_BYTES = 128 * 1024 * 1024;
const mediaBlobSizes = new Map<string, number>();
const mediaBlobTypes = new Map<string, string>();
let cachedBytes = 0, generation = 0;
export const getMediaBlobCacheGeneration = () => generation;
const mediaBlobCache = new Map<string, string>();
const mediaPreviewCache = new Map<string, MediaPreviewDetails>();
const decodedMedia = new Set<string>();
export const isMediaDecoded = (src: string) => decodedMedia.has(src);
export function markMediaDecoded(src: string) {
  if (!src) return;
  decodedMedia.add(src);
  if (decodedMedia.size > MAX_CACHED_ITEMS * 2) decodedMedia.delete(decodedMedia.values().next().value!);
}

export function cacheMediaPreviewDetails(src: string, details: MediaPreviewDetails): void {
  if (!src) return;
  const previous = mediaPreviewCache.get(src);
  if (!previous && mediaPreviewCache.size >= MAX_CACHED_ITEMS) {
    const oldest = mediaPreviewCache.keys().next().value;
    if (oldest) mediaPreviewCache.delete(oldest);
  }
  mediaPreviewCache.set(src, {
    preview: details.preview ?? previous?.preview,
    aspectRatio: normalizeMediaAspectRatio(details.aspectRatio) ?? previous?.aspectRatio,
  });
}

export function getDecodedMediaPreview(src: string): string | undefined {
  return mediaPreviewCache.get(src)?.preview;
}

export function getLocalMediaAspectRatio(src: string): number | undefined {
  return mediaPreviewCache.get(src)?.aspectRatio;
}

export function cacheMediaBlobUrl(serverUrl: string, blobUrl: string, size = 0, contentType = ""): void {
  if (!serverUrl || !blobUrl) return;
  const retainedSize = Number.isFinite(size) && size > 0 ? size : mediaBlobSizes.get(serverUrl) ?? 0;
  const retainedType = contentType || mediaBlobTypes.get(serverUrl) || "";
  const previous = mediaBlobCache.get(serverUrl);
  if (previous && previous !== blobUrl) {
    mediaPreviewCache.delete(previous);
    try { URL.revokeObjectURL(previous); } catch {}
  }
  cachedBytes -= mediaBlobSizes.get(serverUrl) ?? 0;
  mediaBlobCache.delete(serverUrl);
  mediaBlobCache.set(serverUrl, blobUrl);
  mediaBlobSizes.set(serverUrl, retainedSize);
  mediaBlobTypes.set(serverUrl, retainedType);
  cachedBytes += retainedSize;
  while (mediaBlobCache.size > 1 && (mediaBlobCache.size > MAX_CACHED_ITEMS || cachedBytes > MAX_CACHED_BYTES)) {
    const oldest = mediaBlobCache.keys().next().value;
    if (!oldest) break;
    invalidateCachedMediaUrl(oldest);
  }
}

export function getCachedMediaUrl(src: string): string {
  if (!src) return "";
  const cached = mediaBlobCache.get(src);
  if (cached) { mediaBlobCache.delete(src); mediaBlobCache.set(src, cached); }
  return cached || src;
}

export function hasCachedMediaUrl(src: string): boolean {
  if (!src) return false;
  return mediaBlobCache.has(src);
}

export function getMediaBlobCacheEntries() {
  return [...mediaBlobCache].map(([src, url]) => ({ src, url, bytes: mediaBlobSizes.get(src) ?? 0, contentType: mediaBlobTypes.get(src) ?? "" }));
}

export function invalidateCachedMediaUrl(src: string): void {
  if (!src) return;
  mediaPreviewCache.delete(src);
  decodedMedia.delete(src);
  const blobUrl = mediaBlobCache.get(src);
  if (blobUrl) {
    cachedBytes -= mediaBlobSizes.get(src) ?? 0;
    mediaBlobSizes.delete(src);
    mediaBlobTypes.delete(src);
    mediaBlobCache.delete(src);
    mediaPreviewCache.delete(blobUrl);
    decodedMedia.delete(blobUrl);
    if (blobUrl.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // ignore
      }
    }
  }
}

export function clearMediaBlobCache(): void {
  generation++;
  mediaTransfers.clear();
  for (const key of [...mediaBlobCache.keys()]) invalidateCachedMediaUrl(key);
  mediaPreviewCache.clear();
  decodedMedia.clear();
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") window.dispatchEvent(new Event("eclipse:media-cache-cleared"));
}
