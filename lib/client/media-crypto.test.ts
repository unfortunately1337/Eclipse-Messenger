import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetMessageMedia, messageMediaIds, clearEncryptedMedia, collectLegacyMediaUrls, encryptMediaBlob, getEncryptedMediaPreview, resolveEncryptedMediaUrl, resolveMessageMedia } from "./media-crypto";
import { clearMediaBlobCache, hasCachedMediaUrl } from "./media-cache";
const nativeFetch = globalThis.fetch;

describe("client attachment encryption", () => {
  beforeEach(() => { vi.stubGlobal("window", new EventTarget()); });
  afterEach(() => { clearEncryptedMedia(); clearMediaBlobCache(); vi.useRealTimers(); vi.unstubAllGlobals(); });
  it("links only upload IDs and discards local media without affecting a different message", async () => {
    const encrypted = await encryptMediaBlob(new Blob(["test"], { type: "image/png" }));
    const first = encrypted.protectUrl("/media/first", "direct:one", null, { assetId: "asset1", cacheOriginal: true });
    const second = encrypted.protectUrl("/media/second", "direct:one", null, { assetId: "asset2", cacheOriginal: true });
    const text = "__eclipse_media__:" + JSON.stringify({ type: "album", items: [{src:first}, {src:first}, {src:second}] });
    expect(messageMediaIds(text)).toEqual(["asset1", "asset2"]);
    expect(messageMediaIds("just text " + first)).toEqual([]);
    forgetMessageMedia(["__eclipse_media__:" + JSON.stringify({ type: "image", src:first })]);
    expect(hasCachedMediaUrl(first)).toBe(false);
    expect(hasCachedMediaUrl(second)).toBe(true);
  });
  it("shows an uploaded original immediately without downloading its ciphertext again", async () => {
    const original = new Blob(["video bytes"], { type: "video/mp4" });
    const encrypted = await encryptMediaBlob(original);
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    const src = encrypted.protectUrl("/media/video.bin", "direct:test", null, { cacheOriginal: true });
    const shown = resolveEncryptedMediaUrl(src);
    expect(shown).toMatch(/^blob:/); expect(fetcher).not.toHaveBeenCalled();
    expect(await (await nativeFetch(shown)).text()).toBe("video bytes");
    clearEncryptedMedia("direct:test");
    expect(hasCachedMediaUrl(src)).toBe(false);
  });
  it("does not retain an upload from an account that was logged out while uploading", async () => {
    const encrypted = await encryptMediaBlob(new Blob(["private video"], { type: "video/mp4" }));
    clearEncryptedMedia();
    const src = encrypted.protectUrl("/media/video.bin", "direct:test", null, { cacheOriginal: true });
    expect(hasCachedMediaUrl(src)).toBe(false);
  });
  it("exposes an attachment preview before downloading bytes and hides it after expiry", async () => {
    vi.useFakeTimers();
    const encrypted = await encryptMediaBlob(new Blob(["video"], { type: "video/mp4" }));
    const preview = "data:image/jpeg;base64,AA==";
    const src = encrypted.protectUrl("/media/video.bin", "secret:test", new Date(Date.now() + 3000).toISOString(), { preview });
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    expect(getEncryptedMediaPreview(src)).toBe(preview);
    expect(fetcher).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3001);
    expect(getEncryptedMediaPreview(src)).toBeUndefined();
  });
  it("provides the final video proportions even before its encrypted bytes arrive", async () => {
    const encrypted = await encryptMediaBlob(new Blob(["video"], { type: "video/mp4" }));
    const src = encrypted.protectUrl("/media/video.bin", "direct:test", null, { aspectRatio: 9 / 16 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    expect(resolveMessageMedia({ kind: "video", src })).toMatchObject({ src: "", aspectRatio: 9 / 16 });
  });
  it("keeps downloading a video beyond 45 seconds while chunks continue arriving", async () => {
    const encrypted = await encryptMediaBlob(new Blob(["a progressively downloaded video"], { type: "video/mp4" }));
    const bytes = new Uint8Array(await encrypted.blob.arrayBuffer());
    vi.useFakeTimers();
    try {
      const body = new ReadableStream<Uint8Array>({ start(controller) {
        controller.enqueue(bytes.slice(0, 8));
        setTimeout(() => controller.enqueue(bytes.slice(8, 16)), 30_000);
        setTimeout(() => { controller.enqueue(bytes.slice(16)); controller.close(); }, 60_000);
      } });
      const fetcher = vi.fn().mockResolvedValue(new Response(body)); vi.stubGlobal("fetch", fetcher);
      const src = encrypted.protectUrl("/media/slow-video.bin", "direct:test");
      resolveEncryptedMediaUrl(src);
      await vi.advanceTimersByTimeAsync(30_000);
      await vi.advanceTimersByTimeAsync(20_000);
      expect((fetcher.mock.calls[0][1] as RequestInit).signal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(10_000);
      // WebCrypto runs on native workers, outside the simulated download clock.
      vi.useRealTimers();
      await vi.waitFor(() => expect(hasCachedMediaUrl(src)).toBe(true));
      expect(fetcher).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });
  it("retries a failed attachment without requiring another render", async () => {
    const encrypted = await encryptMediaBlob(new Blob(["recovered"], { type: "video/webm" }));
    vi.useFakeTimers();
    try {
      const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValue(new Response(await encrypted.blob.arrayBuffer()));
      vi.stubGlobal("fetch", fetcher);
      const src = encrypted.protectUrl("/media/recover.bin", "direct:test");
      resolveEncryptedMediaUrl(src);
      await vi.advanceTimersByTimeAsync(16_000);
      expect(fetcher).toHaveBeenCalledTimes(4);
      vi.useRealTimers();
      await vi.waitFor(() => expect(hasCachedMediaUrl(src)).toBe(true));
    } finally { vi.useRealTimers(); }
  });
  it("uploads ciphertext and restores bytes without sending the key to the server", async () => {
    const original = new Blob(["private attachment"], { type: "image/png" });
    const protectedFile = await encryptMediaBlob(original);
    expect(await protectedFile.blob.text()).not.toBe(await original.text());
    const fetcher = vi.fn().mockResolvedValue(new Response(await protectedFile.blob.arrayBuffer()));
    vi.stubGlobal("fetch", fetcher);
    const src = protectedFile.protectUrl("/media/media/image/test.bin", "secret:test", new Date(Date.now() + 60000).toISOString());
    expect(resolveEncryptedMediaUrl(src)).toBe("");
    await vi.waitFor(() => expect(hasCachedMediaUrl(src)).toBe(true));
    expect(fetcher).toHaveBeenCalledWith("/media/media/image/test.bin", expect.objectContaining({ cache: "no-store" }));
    const displayUrl = resolveEncryptedMediaUrl(src);
    expect(displayUrl).toMatch(/^blob:/);
    const restored = await nativeFetch(displayUrl);
    expect(await restored.text()).toBe(await original.text());
    const raw = { kind: "image", src, caption: "test" };
    expect(resolveMessageMedia(raw).src).toBe(displayUrl);
    expect(raw.src).toBe(src);
    clearEncryptedMedia("secret:test");
    expect(hasCachedMediaUrl(src)).toBe(false);
  });
  it("does not fetch expired attachments", async () => {
    const file = await encryptMediaBlob(new Blob(["private"]));
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    expect(resolveEncryptedMediaUrl(file.protectUrl("/media/test", "secret:test", new Date(0).toISOString()))).toBe("");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("keeps offscreen media metadata without starting a download", async () => {
    const encrypted = await encryptMediaBlob(new Blob(["visible soon"], { type: "image/jpeg" }));
    const preview = "data:image/jpeg;base64,AA==";
    const src = encrypted.protectUrl("/media/offscreen.bin", "direct:test", null, { preview, aspectRatio: .5 });
    const fetcher = vi.fn().mockResolvedValue(new Response(await encrypted.blob.arrayBuffer()));
    vi.stubGlobal("fetch", fetcher);
    expect(resolveMessageMedia({ kind: "image", src }, false)).toMatchObject({ src: "", preview, aspectRatio: .5 });
    expect(fetcher).not.toHaveBeenCalled();
    resolveMessageMedia({ kind: "image", src });
    await vi.waitFor(() => expect(hasCachedMediaUrl(src)).toBe(true));
    expect(fetcher).toHaveBeenCalledOnce();
    expect(resolveMessageMedia({ kind: "image", src }, false).src).toMatch(/^blob:/);
  });
  it("reuses validated envelopes while checking expiry on every preview read", async () => {
    vi.useFakeTimers();
    try {
      const encrypted = await encryptMediaBlob(new Blob(["preview"]));
      const preview = "data:image/jpeg;base64,AA==";
      const src = encrypted.protectUrl("/media/metadata.bin", "secret:test", new Date(Date.now() + 1000).toISOString(), { preview });
      const parse = vi.spyOn(JSON, "parse");
      for (let i = 0; i < 100; i++) expect(getEncryptedMediaPreview(src)).toBe(preview);
      expect(parse).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1001);
      expect(getEncryptedMediaPreview(src)).toBeUndefined();
      parse.mockRestore();
      clearEncryptedMedia();
    } finally { vi.useRealTimers(); }
  });
  it("bounds concurrent attachment downloads instead of flooding a long chat", async () => {
    const encrypted = await encryptMediaBlob(new Blob(["video"], { type: "video/mp4" }));
    const bytes = await encrypted.blob.arrayBuffer();
    const finishes: Array<(response: Response) => void> = [];
    const fetcher = vi.fn(() => new Promise<Response>(resolve => finishes.push(resolve)));
    vi.stubGlobal("fetch", fetcher);
    const urls = Array.from({ length: 4 }, (_, index) => encrypted.protectUrl(`/media/${index}`, "direct:test"));
    urls.forEach(resolveEncryptedMediaUrl);
    expect(fetcher).toHaveBeenCalledTimes(2);
    finishes[0](new Response(bytes));
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    finishes[1](new Response(bytes));
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));
    finishes.slice(2).forEach(finish => finish(new Response(bytes)));
    await vi.waitFor(() => expect(urls.every(hasCachedMediaUrl)).toBe(true));
  });
  it("recovers a transient download failure without leaving the recording blank", async () => {
    const file = await encryptMediaBlob(new Blob(["voice bytes"], { type: "audio/webm;codecs=opus" }));
    const fetcher = vi.fn().mockRejectedValueOnce(new TypeError("network interrupted"))
      .mockResolvedValueOnce(new Response(await file.blob.arrayBuffer()));
    vi.stubGlobal("fetch", fetcher);
    const src = file.protectUrl("/media/retry.bin", "direct:test");
    resolveEncryptedMediaUrl(src);
    await vi.waitFor(() => expect(hasCachedMediaUrl(src)).toBe(true));
    expect(fetcher).toHaveBeenCalledTimes(2);
    const restored = await nativeFetch(resolveEncryptedMediaUrl(src));
    expect(await restored.text()).toBe("voice bytes");
    expect(restored.headers.get("content-type")).toBe("audio/webm;codecs=opus");
  });
  it("never caches a late decryption after logout", async () => {
    const file = await encryptMediaBlob(new Blob(["private"]));
    let finish!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => { finish = resolve; })));
    const src = file.protectUrl("/media/test", "secret:test");
    resolveEncryptedMediaUrl(src); clearEncryptedMedia();
    finish(new Response(await file.blob.arrayBuffer()));
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(hasCachedMediaUrl(src)).toBe(false);
  });
  it("does not schedule retries that resurrect an explicitly cleared media cache", async () => {
    const file = await encryptMediaBlob(new Blob(["private recording"], { type: "audio/webm" }));
    const src = file.protectUrl("/media/cancelled.bin", "direct:test");
    const fetcher = vi.fn((_url, options: RequestInit) => new Promise<Response>((_resolve, reject) => {
      options.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
    }));
    vi.stubGlobal("fetch", fetcher); vi.useFakeTimers();
    resolveEncryptedMediaUrl(src); clearMediaBlobCache();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(fetcher).toHaveBeenCalledOnce(); expect(hasCachedMediaUrl(src)).toBe(false);
  });
  it("rejects tampered ciphertext", async () => {
    const file = await encryptMediaBlob(new Blob(["private"]));
    const bytes = new Uint8Array(await file.blob.arrayBuffer()); bytes[0] ^= 1;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(bytes)));
    const src = file.protectUrl("/media/test", "conversation:test");
    resolveEncryptedMediaUrl(src);
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(hasCachedMediaUrl(src)).toBe(false);
  });
  it("collects only original local legacy attachments for owner migration", () => {
    expect(collectLegacyMediaUrls('__eclipse_media__:{"type":"album","items":[{"src":"/media/one"},{"src":"https://evil.invalid/a"},{"src":"/media/two#eclipse-e2e=key"}]}')).toEqual(["/media/one"]);
  });
});
