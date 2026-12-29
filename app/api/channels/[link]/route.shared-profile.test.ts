import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const fake = vi.hoisted(() => ({ query: vi.fn(), user: vi.fn() }));
vi.mock("@/lib/server/prisma", () => ({ prisma: { $queryRaw: fake.query } }));
vi.mock("@/lib/server/auth", () => ({ requireUserFromRequest: fake.user }));
vi.mock("@/lib/server/csrf", () => ({ ensureCsrfCookie: vi.fn(), verifyCsrf: vi.fn() }));
vi.mock("@/lib/server/privacy-settings", () => ({ getPrivacyDisplayName: vi.fn(), getPrivacySettingsBatch: async () => new Map() }));
vi.mock("@/lib/server/contacts", () => ({ getContactsMap: async () => new Map() }));
vi.mock("@/lib/server/media-meta", () => ({ getMediaUploadedAt: async () => null }));
vi.mock("@/lib/server/community-settings", () => ({ communitySettingsSchema: {}, updateCommunitySettings: vi.fn() }));
import { GET } from "./route";
const channel = { id: "original-channel", link: "renamed", name: "Original", subscribersCount: 0, avatarUrl: "/fixture", ownerId: "owner", isPublic: true, isSubscribed: false };
const params = { params: Promise.resolve({ link: "@OldHandle" }) };
const request = (id?: string) => GET(new NextRequest("https://eclpse.ru/api/channels/OldHandle" + (id === undefined ? "" : "?sharedChannelId=" + encodeURIComponent(id))), params);
beforeEach(() => {
  vi.resetAllMocks(); fake.user.mockResolvedValue({ user: { id: "viewer" }});
});
it("resolves a renamed shared channel by stable id without using its stale handle", async () => {
  fake.query.mockResolvedValueOnce([channel]).mockResolvedValueOnce([]);
  const result = await request(channel.id);
  expect(result.status).toBe(200);
  expect((await result.json()).data.channel).toMatchObject({ id: channel.id, link: "renamed" });
  expect(result.headers.get("Cache-Control")).toBe("private, no-store");
  expect(fake.query.mock.calls[0][2]).toMatchObject({ sql: 'c."id" = ?', values: [channel.id] });
});
it("keeps ordinary handle lookups and never falls back to a recycled handle", async () => {
  fake.query.mockResolvedValueOnce([channel]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
  expect((await request()).status).toBe(200);
  expect(fake.query.mock.calls[0][2]).toMatchObject({ sql: 'c."link" = ?', values: ["oldhandle"] });
  expect((await request("removed-channel")).status).toBe(404);
  expect(fake.query).toHaveBeenCalledTimes(3);
});
it("does not reveal a private shared channel to nonmembers", async () => {
  fake.query.mockResolvedValueOnce([{ ...channel, isPublic: false }]);
  const result = await request(channel.id);
  expect(result.status).toBe(404);
  expect(fake.query).toHaveBeenCalledTimes(1);
  expect(await result.text()).not.toContain("Original");
});
it("permits existing members and rejects malformed IDs before any channel lookup", async () => {
  fake.query.mockResolvedValueOnce([{ ...channel, isPublic: false, isSubscribed: true }]).mockResolvedValueOnce([]);
  expect((await request(channel.id)).status).toBe(200);
  expect((await request("../bad")).status).toBe(404);
  expect(fake.query).toHaveBeenCalledTimes(2);
});

