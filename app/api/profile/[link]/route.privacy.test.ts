import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const fake = vi.hoisted(() => ({
  cache: vi.fn(),
  store: vi.fn(),
  mget: vi.fn(),
  user: vi.fn(),
  session: vi.fn(),
  privacy: vi.fn(),
  direct: vi.fn(),
  moon: vi.fn(),
}));

vi.mock("@/lib/server/redis", () => ({ redis: { get: fake.cache, mget: fake.mget, set: fake.store } }));
vi.mock("@/lib/server/prisma", () => ({ prisma: { user: { findFirst: (options: { select?: { moonBalance?: boolean } }) =>
  (options.select?.moonBalance ? fake.moon : fake.user)(options) } } }));
vi.mock("@/lib/server/session", () => ({ getSessionFromRequest: fake.session }));
vi.mock("@/lib/server/chat", () => ({ findDirectConversation: fake.direct }));
vi.mock("@/lib/server/media-meta", () => ({ getMediaUploadedAt: async () => null }));
vi.mock("@/lib/server/privacy-settings", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/server/privacy-settings")>(),
  getPrivacySettings: fake.privacy,
  canViewerSeePresence: () => true,
  canViewerSeeLastSeen: () => true,
  getPrivacyDisplayName: (_viewer: string, _subject: string, name: string) => name,
  shouldHideUsername: () => false,
}));

import { GET } from "./route";

const subject = {
  id: "subject",
  link: "fixture",
  displayName: "Example Profile",
  isBot: false,
  presenceVisibility: "all",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
  secondaryLinks: [],
};

const profile = (includeMoonBalance = false) => GET(new NextRequest(`https://eclipse.test/api/profile/fixture${includeMoonBalance ? "?includeMoonBalance=1" : ""}`), {
  params: Promise.resolve({ link: "fixture" }),
});

beforeEach(() => {
  vi.resetAllMocks();
  fake.cache.mockResolvedValue(null);
  fake.store.mockResolvedValue("OK");
  fake.user.mockResolvedValue(subject);
  fake.session.mockResolvedValue(null);
  fake.privacy.mockResolvedValue({ allowProfileLink: false });
  fake.direct.mockResolvedValue(null);
  fake.moon.mockResolvedValue({ moonBalance: 42 });
});

it.each(["database", "cache"])("reads current public link permission from %s profile data", async source => {
  if (source === "cache") fake.cache.mockResolvedValue(JSON.stringify(subject));
  expect((await profile()).status).toBe(404);

  fake.privacy.mockResolvedValue({ allowProfileLink: true });
  const result = await profile();
  expect(result.status).toBe(200);
  expect((await result.json()).data).toEqual(expect.objectContaining({ id: subject.id }));
  expect(fake.direct).not.toHaveBeenCalled();
});

it("retains the owner's own profile details when public links are disabled", async () => {
  fake.session.mockResolvedValue({ data: { userId: subject.id } });
  expect((await profile()).status).toBe(200);
  expect(fake.direct).not.toHaveBeenCalled();
});

it("checks for an existing direct conversation with the current viewer", async () => {
  fake.session.mockResolvedValue({ data: { userId: "viewer" } });
  expect((await profile()).status).toBe(404);
  fake.direct.mockResolvedValue("existing-direct-chat");
  expect((await profile()).status).toBe(200);
  expect(fake.direct).toHaveBeenCalledWith("viewer", subject.id);
});

function optedInCache(showMoonBalance = true) {
  const value = showMoonBalance ? "1" : "0";
  fake.cache.mockImplementation(async (key: string) => key.startsWith("privacy:show-moon-balance:")
    ? value
    : JSON.stringify({ ...subject, publicMoonBalance: 999, moonBalance: 999, balance: 999, operations: ["stale"] }));
  fake.mget.mockResolvedValue([value, JSON.stringify({ allowProfileLink: true })]);
}

it("does not load or emit a Moons balance for ordinary profile previews or for the owner", async () => {
  optedInCache();
  fake.privacy.mockResolvedValue({ allowProfileLink: true, showMoonBalance: true });
  const preview = (await (await profile()).json()).data;
  for (const key of ["publicMoonBalance", "moonBalance", "balance", "operations"]) expect(preview).not.toHaveProperty(key);
  fake.session.mockResolvedValue({ data: { userId: subject.id } });
  expect((await (await profile(true)).json()).data).not.toHaveProperty("publicMoonBalance");
  expect(fake.moon).not.toHaveBeenCalled();
});

it("uses the current profile owner's opt-in, not the viewer or stale discovery cache", async () => {
  fake.session.mockResolvedValue({ data: { userId: "other-account" } });
  optedInCache(false);
  fake.privacy.mockResolvedValue({ allowProfileLink: true, showMoonBalance: false });
  expect((await (await profile(true)).json()).data).not.toHaveProperty("publicMoonBalance");
  expect(fake.moon).not.toHaveBeenCalled();

  optedInCache();
  fake.privacy.mockResolvedValue({ allowProfileLink: true, showMoonBalance: true });
  const visible = await profile(true);
  expect(visible.headers.get("Cache-Control")).toBe("private, no-store");
  expect((await visible.json()).data).toEqual(expect.objectContaining({ id: subject.id, publicMoonBalance: 42 }));
  expect(fake.moon).toHaveBeenCalledWith({
    where: {
      id: subject.id, isBot: false, isSystemAccount: false, moonBalance: { gt: 0 },
      OR: ["link", "link2", "link3", "link4", "link5"].map(field => ({ [field]: { equals: subject.link, mode: "insensitive" } })),
    },
    select: { moonBalance: true },
  });

  // Simulate opt-out while a request held an enabled initial consent snapshot.
  fake.mget.mockResolvedValueOnce(["0", JSON.stringify({ allowProfileLink: true })]);
  expect((await (await profile(true)).json()).data).not.toHaveProperty("publicMoonBalance");
  fake.mget.mockResolvedValueOnce(["1", JSON.stringify({ allowProfileLink: false })]);
  expect((await (await profile(true)).json()).data).not.toHaveProperty("publicMoonBalance");
  expect(fake.mget).toHaveBeenCalledWith("privacy:show-moon-balance:v1:" + subject.id, "privacy:settings:v2:" + subject.id);
  expect(fake.store).not.toHaveBeenCalled();
});

it.each([0, -2, 1.5, NaN, undefined])("does not disclose a non-positive, invalid, or missing balance %s", async value => {
  optedInCache();
  fake.privacy.mockResolvedValue({ allowProfileLink: true, showMoonBalance: true });
  fake.moon.mockResolvedValue(value === undefined ? null : { moonBalance: value });
  expect((await (await profile(true)).json()).data).not.toHaveProperty("publicMoonBalance");
});

it("fails closed when the balance or secondary consent lookup is unavailable", async () => {
  optedInCache();
  fake.privacy.mockResolvedValue({ allowProfileLink: true, showMoonBalance: true });
  fake.moon.mockRejectedValueOnce(new Error("wallet unavailable"));
  expect((await (await profile(true)).json()).data).not.toHaveProperty("publicMoonBalance");

  fake.mget.mockRejectedValueOnce(new Error("privacy unavailable"));
  expect((await (await profile(true)).json()).data).not.toHaveProperty("publicMoonBalance");
  fake.mget.mockResolvedValueOnce(["1", "malformed settings"]);
  expect((await (await profile(true)).json()).data).not.toHaveProperty("publicMoonBalance");
});

it("does not reveal a balance when the profile is unavailable by link, even for an existing chat", async () => {
  optedInCache();
  fake.privacy.mockResolvedValue({ allowProfileLink: false, showMoonBalance: true });
  expect((await profile(true)).status).toBe(404);
  fake.session.mockResolvedValue({ data: { userId: "viewer" } });
  fake.direct.mockResolvedValue("existing-chat");
  const withinChat = await profile(true);
  expect(withinChat.status).toBe(200);
  expect((await withinChat.json()).data).not.toHaveProperty("publicMoonBalance");
  expect(fake.moon).not.toHaveBeenCalled();
});

it("retains existing public access for an anonymous visitor to a public opted-in profile", async () => {
  optedInCache();
  fake.privacy.mockResolvedValue({ allowProfileLink: true, showMoonBalance: true });
  expect((await (await profile(true)).json()).data).toMatchObject({ publicMoonBalance: 42 });
});
