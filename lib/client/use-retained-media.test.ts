import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clearMediaBlobCache, getCachedMediaUrl, hasCachedMediaUrl } from "./media-cache";
import { mediaSourceSnapshot, notifyMediaSource, retainMediaUrl, subscribeRetainedMedia } from "./use-retained-media";
import { clearEncryptedMedia } from "./media-crypto";

beforeEach(() => { vi.stubGlobal("window", new EventTarget()); });
afterEach(() => { clearMediaBlobCache(); vi.unstubAllGlobals(); });
const image = () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } });

it("isolates attachment readiness, including a completion before subscription", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => image()));
  const a = vi.fn(), b = vi.fn();
  const stopA = subscribeRetainedMedia("/media/a", a), stopB = subscribeRetainedMedia("/media/b", b);
  try {
    const beforeA = mediaSourceSnapshot(["/media/a"]), beforeB = mediaSourceSnapshot(["/media/b"]);
    notifyMediaSource("/media/a");
    expect(a).toHaveBeenCalledOnce();
    expect(b).not.toHaveBeenCalled();
    expect(mediaSourceSnapshot(["/media/a"])).not.toBe(beforeA);
    expect(mediaSourceSnapshot(["/media/b"])).toBe(beforeB);
    const before = mediaSourceSnapshot(["/media/already-ready.png"]);
    await retainMediaUrl("/media/already-ready.png");
    expect(mediaSourceSnapshot(["/media/already-ready.png"])).not.toBe(before);
  } finally { stopA(); stopB(); }
});

it("shares the download and reuses viewed media after navigation", async () => {
  const fetcher = vi.fn().mockResolvedValue(image());
  vi.stubGlobal("fetch", fetcher);
  const src = "/media/retained-avatar.png";
  await Promise.all([retainMediaUrl(src), retainMediaUrl(src)]);
  const cached = getCachedMediaUrl(src);
  expect(cached).toMatch(/^blob:/);
  window.dispatchEvent(new Event("visibilitychange"));
  await retainMediaUrl(src);
  expect(getCachedMediaUrl(src)).toBe(cached);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher.mock.calls[0][1]).toMatchObject({ credentials: "same-origin", cache: "no-store" });
});

it("aborts old requests and does not restore another account's cache", async () => {
  let finish!: (value: Response) => void;
  const fetcher = vi.fn().mockReturnValue(new Promise<Response>(resolve => { finish = resolve; }));
  vi.stubGlobal("fetch", fetcher);
  const src = "/media/previous-account.png";
  const download = retainMediaUrl(src);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  clearMediaBlobCache();
  expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
  finish(image());
  await download;
  expect(hasCachedMediaUrl(src)).toBe(false);
  fetcher.mockResolvedValue(image());
  await retainMediaUrl(src);
  expect(hasCachedMediaUrl(src)).toBe(true);
});

it("leaves encrypted attachments and external URLs to their own loaders", async () => {
  const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
  await retainMediaUrl("/media/cipher.bin#eclipse-e2e=protected");
  await retainMediaUrl("https://example.com/avatar.jpg");
  expect(fetcher).not.toHaveBeenCalled();
});

it("keeps unrelated avatar work alive when a secret conversation's media is cleared", async () => {
  let finish!: (value: Response) => void;
  const fetcher = vi.fn().mockReturnValue(new Promise<Response>(resolve => { finish = resolve; }));
  vi.stubGlobal("fetch", fetcher);
  const src = "/media/unrelated-avatar.png", pending = retainMediaUrl(src);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  clearEncryptedMedia("secret:other");
  expect(fetcher.mock.calls[0][1].signal.aborted).toBe(false);
  finish(image()); await pending;
  expect(hasCachedMediaUrl(src)).toBe(true);
});

it("notifies only consumers of the completed source without rerendering the whole chat", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => image()));
  const a = vi.fn(), b = vi.fn(), globalRefresh = vi.fn();
  const stopA = subscribeRetainedMedia("/media/a.png", a), stopB = subscribeRetainedMedia("/media/b.png", b);
  window.addEventListener("eclipse:media-ready", globalRefresh);
  try {
    await retainMediaUrl("/media/a.png");
    expect(a).toHaveBeenCalledOnce();
    expect(b).not.toHaveBeenCalled();
    expect(globalRefresh).not.toHaveBeenCalled();
    let stale: boolean | undefined;
    window.addEventListener("eclipse:media-cache-cleared", () => { stale = hasCachedMediaUrl("/media/a.png"); }, { once: true });
    clearMediaBlobCache();
    expect(a).toHaveBeenCalledTimes(2);
    expect(b).toHaveBeenCalledOnce();
    expect(stale).toBe(false);
  } finally { stopA(); stopB(); }
});
