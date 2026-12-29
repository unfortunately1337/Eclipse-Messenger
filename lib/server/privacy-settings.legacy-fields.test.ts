import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const fake = vi.hoisted(() => ({
  values: new Map<string, string>(),
  get: vi.fn(),
  mget: vi.fn(),
  set: vi.fn(),
  del: vi.fn(),
}));

vi.mock("@/lib/server/prisma", () => ({
  prisma: {
    user: {
      findUnique: async () => ({ presenceVisibility: "all" }),
      findMany: async () => [{ id: "viewer", presenceVisibility: "all" }],
      update: async () => ({ id: "viewer" }),
    },
    contact: { findMany: async () => [] },
    conversation: { findMany: async () => [] },
    groupMember: { findMany: async () => [] },
  },
}));
vi.mock("@/lib/server/redis", () => ({
  redis: { get: fake.get, mget: fake.mget, set: fake.set, del: fake.del },
}));
vi.mock("@/lib/server/auth", () => ({
  requireUserFromRequest: async () => ({
    user: { id: "viewer", displayName: "Example", link: "fixture", avatarUrl: "/avatar.png" },
  }),
}));
vi.mock("@/lib/server/csrf", () => ({ ensureCsrfCookie: vi.fn(), verifyCsrf: vi.fn() }));
vi.mock("@/lib/server/chat-list", () => ({ invalidateChatListPayloadCache: vi.fn() }));
vi.mock("@/lib/server/realtime", () => ({
  triggerRealtimeEvent: vi.fn(),
  userPrivateChannel: (id: string) => id,
}));

import { GET, PATCH } from "@/app/api/settings/privacy/route";
import { getPrivacySettingsBatch } from "./privacy-settings";

const settingsKey = "privacy:settings:v2:viewer";
const oldDeadlineKey = "privacy:auto-delete-chat:viewer:conversation";
const url = "https://eclipse.test/api/settings/privacy";

beforeEach(() => {
  vi.resetAllMocks();
  fake.values.clear();
  fake.values.set(settingsKey, JSON.stringify({
    newChatAutoDeleteDays: 1,
    autoHideRevision: "retired-revision",
    autoDeleteReadMessages: true,
    showTyping: false,
  }));
  fake.values.set(oldDeadlineKey, "1");
  fake.get.mockImplementation(async (key: string) => fake.values.get(key) ?? null);
  fake.mget.mockImplementation(async (...keys: string[]) => keys.map(key => fake.values.get(key) ?? null));
  fake.set.mockImplementation(async (key: string, value: string) => {
    fake.values.set(key, value);
    return "OK";
  });
  fake.del.mockResolvedValue(1);
});

it("does not expose retired settings on the account or batch profile settings paths", async () => {
  const res = await GET(new NextRequest(url));
  expect(res.status).toBe(200);
  const api = (await res.json()).data;
  const batch = (await getPrivacySettingsBatch(["viewer"])).get("viewer");
  for (const settings of [api, batch]) {
    expect(settings).not.toHaveProperty("newChatAutoDeleteDays");
    expect(settings).not.toHaveProperty("autoHideRevision");
    expect(settings).toMatchObject({ autoDeleteReadMessages: true, showTyping: false });
  }
});

it("ignores outdated clients' retired setting without deleting chat data or changing other settings", async () => {
  const res = await PATCH(new NextRequest(url, {
    method: "PATCH",
    body: JSON.stringify({ newChatAutoDeleteDays: 30, allowUsernameSearch: false }),
  }));
  expect(res.status).toBe(200);
  const response = (await res.json()).data;
  const stored = JSON.parse(fake.values.get(settingsKey)!);
  for (const settings of [response, stored]) {
    expect(settings).not.toHaveProperty("newChatAutoDeleteDays");
    expect(settings).not.toHaveProperty("autoHideRevision");
    expect(settings).toMatchObject({ allowUsernameSearch: false, autoDeleteReadMessages: true, showTyping: false });
  }
  expect(fake.values.get(oldDeadlineKey)).toBe("1");
  expect(fake.get).not.toHaveBeenCalledWith(oldDeadlineKey);
  expect(fake.del).not.toHaveBeenCalledWith(oldDeadlineKey);
});

const moonConsentKey = "privacy:show-moon-balance:v1:viewer";
const patch = (body: Record<string, unknown>) => PATCH(new NextRequest(url, {
  method: "PATCH",
  body: JSON.stringify(body),
}));

it("defaults balance publication off, ignores legacy values, and binds changes to the signed-in account", async () => {
  fake.values.set(settingsKey, JSON.stringify({ showMoonBalance: true, autoDeleteReadMessages: true }));
  const initial = await GET(new NextRequest(url));
  expect(initial.headers.get("Cache-Control")).toBe("private, no-store");
  expect((await initial.json()).data).toMatchObject({ userId: "viewer", showMoonBalance: false });

  for (const body of [
    { showMoonBalance: true },
    { showMoonBalance: true, expectedUserId: "other-account" },
    { showMoonBalance: false, expectedUserId: "other-account" },
  ]) {
    expect((await patch(body)).status).toBe(409);
  }
  expect(fake.values.has(moonConsentKey)).toBe(false);
  expect((await patch({ showMoonBalance: "true", expectedUserId: "viewer" })).status).toBe(400);
});

it("persists an explicit account opt-in and does not let unrelated or stale saves revive it after opt-out", async () => {
  const account = { expectedUserId: "viewer" };
  const originalSettings = fake.values.get(settingsKey);
  expect((await patch({ ...account, showMoonBalance: true, allowProfileLink: true })).status).toBe(400);
  const enabled = await patch({ ...account, showMoonBalance: true });
  expect(enabled.status).toBe(200);
  expect((await enabled.json()).data).toMatchObject({ userId: "viewer", showMoonBalance: true });
  expect(fake.values.get(moonConsentKey)).toBe("1");
  expect(fake.values.get(settingsKey)).toBe(originalSettings);
  const disabled = await patch({ ...account, showMoonBalance: false });
  expect((await disabled.json()).data).toMatchObject({ showMoonBalance: false });
  expect(fake.values.get(moonConsentKey)).toBe("0");
  // A stale generic record is never consent and an unrelated PATCH cannot change the dedicated key.
  fake.values.set(settingsKey, JSON.stringify({ showMoonBalance: true, autoDeleteReadMessages: true }));
  const unrelated = await patch({ allowUsernameSearch: false });
  expect((await unrelated.json()).data).toMatchObject({
    showMoonBalance: false, allowUsernameSearch: false, autoDeleteReadMessages: true,
  });
  expect(fake.values.get(moonConsentKey)).toBe("0");
});
