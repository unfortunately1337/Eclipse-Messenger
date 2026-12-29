import sharp from "sharp";
import { getMediaObjectStream } from "./media-storage";

// Access is checked by the route before consulting this shared image cache.
const previews = new Map<string, { expires: number; result: Promise<Buffer> }>();
const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
let active = 0;
const waiting: Array<() => void> = [];
async function withPreviewSlot(task: () => Promise<Buffer>) {
  if (active >= 2) {
    if (waiting.length >= 32) throw new Error("Preview queue full");
    await new Promise<void>(resolve => waiting.push(resolve));
  } else active++;
  try { return await task(); }
  finally { const next = waiting.shift(); if (next) next(); else active--; }
}

export function getSmallMediaPreview(bucket: string, objectKey: string) {
  const key = `${bucket}/${objectKey}`;
  const cached = previews.get(key);
  if (cached && cached.expires > Date.now()) return cached.result;
  const result = withPreviewSlot(async () => {
    const source = await getMediaObjectStream(bucket, objectKey);
    if (!source.contentType.startsWith("image/") || source.contentType === "image/svg+xml"
      || (source.contentLength && source.contentLength > MAX_SOURCE_BYTES)) throw new Error("Unsupported preview");
    const reader = (source.body as ReadableStream<Uint8Array>).getReader();
    const chunks: Buffer[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > MAX_SOURCE_BYTES) throw new Error("Preview source too large");
        chunks.push(Buffer.from(value));
      }
    } finally { await reader.cancel().catch(() => {}); }
    return sharp(Buffer.concat(chunks), { limitInputPixels: 40_000_000, pages: 1 })
      .rotate().resize(32, 32, { fit: "inside", withoutEnlargement: true }).webp({ quality: 45, effort: 1 }).toBuffer();
  });
  previews.set(key, { expires: Date.now() + 10 * 60_000, result });
  if (previews.size > 256) previews.delete(previews.keys().next().value!);
  void result.catch(() => { if (previews.get(key)?.result === result) previews.delete(key); });
  return result;
}
