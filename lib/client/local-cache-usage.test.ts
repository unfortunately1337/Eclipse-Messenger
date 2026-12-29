import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cacheMediaBlobUrl, clearMediaBlobCache, hasCachedMediaUrl } from "./media-cache";
import { cacheBreakdown, cacheCategory, clearLocalCacheUsage, formatCacheBytes, readLocalCacheUsage } from "./local-cache-usage";

function storage() {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); }, removeItem: (key: string) => { data.delete(key); } };
}
let local: ReturnType<typeof storage>, session: ReturnType<typeof storage>;
let stores: Map<string, Map<string, Response>>;
beforeEach(() => {
  local = storage(); session = storage(); stores = new Map();
  vi.stubGlobal("window", Object.assign(new EventTarget(), { localStorage: local, sessionStorage: session }));
  vi.stubGlobal("caches", {
    keys: async () => [...stores.keys()], open: async (name: string) => {
      const entries = stores.get(name)!;
      return { keys: async () => [...entries.keys()].map(url => new Request(url)),
        match: async (key: Request) => entries.get(key.url)?.clone(), delete: async (key: string) => entries.delete(key) };
    },
  });
});
afterEach(() => { clearMediaBlobCache(); vi.unstubAllGlobals(); });

it("measures bytes from real media and cache entries instead of splitting browser quota by fixed shares", async () => {
  cacheMediaBlobUrl("/media/photo", "blob:photo", 20_000, "image/webp");
  cacheMediaBlobUrl("/media/voice", "blob:voice", 10_000, "audio/ogg");
  const key = "eclipse:cache:chat-list:v3:alice";
  local.setItem(key, "saved chats");
  local.setItem("eclipse:e2e:keyring:v2:alice", "PRIVATE KEY");
  stores.set("eclipse-media-v1", new Map([["https://eclpse.ru/media/video", new Response(new Uint8Array(50_000), { headers: { "content-type": "video/mp4", "content-length": "1" } })]]));
  stores.set("eclipse-call-notifications-v1", new Map([["https://eclpse.ru/call", new Response("private call")]]));
  const usage = await readLocalCacheUsage();
  expect(usage.entries.reduce((sum, entry) => sum + entry.bytes, 0)).toBe(80_000 + (key.length + "saved chats".length) * 2);
  const breakdown = cacheBreakdown(usage.entries);
  expect(breakdown.find(row => row.id === "video")?.bytes).toBe(50_000);
  expect(breakdown.find(row => row.id === "stickers")?.percent).toBe(0);
  expect(breakdown.reduce((sum, row) => sum + Math.round(row.percent * 10), 0)).toBe(1000);
  expect(formatCacheBytes(50_000)).toBe("48.8 KB");
});

it("clears only selected categories and preserves keys, preferences, unsent messages and other caches", async () => {
  cacheMediaBlobUrl("/media/photo", "blob:photo", 25_000, "image/jpeg");
  cacheMediaBlobUrl("/media/video", "blob:video", 50_000, "video/webm");
  local.setItem("eclipse:e2e:pwd-master:v1:alice", "master");
  local.setItem("eclipse:cache:conv:persistent:v2:alice:chat", "history snapshot");
  local.setItem("eclipse:draft:alice", "unsent");
  session.setItem("eclipse:auth:password-handoff:v2", "pending");
  stores.set("eclipse-media-v1", new Map([["https://eclpse.ru/stickers/a.webp", new Response(new Uint8Array(1024), { headers: { "content-type": "image/webp" } })]]));
  stores.set("eclipse-language-v1", new Map([["https://eclpse.ru/locale", new Response("en")]]));
  expect(await clearLocalCacheUsage(await readLocalCacheUsage(), new Set(["photos"]))).toBe(25_000);
  expect(hasCachedMediaUrl("/media/photo")).toBe(false);
  expect(hasCachedMediaUrl("/media/video")).toBe(true);
  const rest = await readLocalCacheUsage();
  expect(cacheBreakdown(rest.entries).find(row => row.id === "photos")?.bytes).toBe(0);
  await clearLocalCacheUsage(rest, new Set(["other", "video", "stickers", "audio"]));
  expect((await readLocalCacheUsage()).entries).toHaveLength(0);
  expect(local.getItem("eclipse:e2e:pwd-master:v1:alice")).toBe("master");
  expect(local.getItem("eclipse:draft:alice")).toBe("unsent");
  expect(session.getItem("eclipse:auth:password-handoff:v2")).toBe("pending");
  expect(stores.get("eclipse-language-v1")?.size).toBe(1);
});

it("rejects stale account snapshots and leaves refreshed entries intact", async () => {
  cacheMediaBlobUrl("/media/a", "blob:old", 100, "image/png");
  const usage = await readLocalCacheUsage();
  cacheMediaBlobUrl("/media/a", "blob:new", 200, "image/png");
  expect(await clearLocalCacheUsage(usage, new Set(["photos"]))).toBe(0);
  expect(hasCachedMediaUrl("/media/a")).toBe(true);
  clearMediaBlobCache();
  await expect(clearLocalCacheUsage(usage, new Set(["photos"]))).rejects.toThrow("scope changed");
});

it("classifies encrypted media and keeps small sizes visible without invented percentages", () => {
  expect(cacheCategory('/media/opaque#eclipse-e2e=' + encodeURIComponent(JSON.stringify({ m: "video/mp4" })))).toBe("video");
  expect(cacheCategory("/stickers/animated.webm", "video/webm")).toBe("stickers");
  expect(formatCacheBytes(20, "ru")).toBe("20 Б");
  expect(formatCacheBytes(0)).toBe("0 B");
  expect(cacheBreakdown([]).every(row => row.bytes === 0 && row.percent === 0)).toBe(true);
});

it("preserves measured size and type when an optimistic preview replaces the same cached file", async () => {
  cacheMediaBlobUrl("/media/recording", "blob:original", 50_000, "video/mp4");
  cacheMediaBlobUrl("/media/recording", "blob:optimistic");
  const rows = cacheBreakdown((await readLocalCacheUsage()).entries);
  expect(rows.find(row => row.id === "video")).toMatchObject({ bytes: 50_000, percent: 100 });
});
