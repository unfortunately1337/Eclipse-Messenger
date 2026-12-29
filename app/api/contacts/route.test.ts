import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mock = vi.hoisted(() => ({ contacts: vi.fn(), conversations: vi.fn(), users: vi.fn(), privacy: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ requireUserFromRequest: async () => ({ user: { id: "viewer" } }) }));
vi.mock("@/lib/server/contacts", () => ({ getContactsMap: mock.contacts }));
vi.mock("@/lib/server/prisma", () => ({ prisma: { user: { findMany: mock.users }, conversation: { findMany: mock.conversations } } }));
vi.mock("@/lib/server/privacy-settings", () => ({
  getPrivacySettings: mock.privacy,
  getPrivacyDisplayName: (_viewer: string, _peer: string, displayName: string) => displayName,
  shouldHideUsername: (_viewer: string, _peer: string, settings: { hideUsername?: boolean }) => Boolean(settings.hideUsername),
  canViewerSeeLastSeen: () => false,
  canViewerSeePresence: () => false,
}));
import { GET } from "./route";

const updatedAt = new Date("2026-01-02T00:00:00Z");
const row = (id: string) => ({ id, link: `${id}_link`, displayName: id, avatarUrl: null, createdAt: updatedAt });
const conversation = (id: string, peer: string) => ({ id, updatedAt, participants: [{ userId: "viewer" }, { userId: peer }] });
const request = (scope = "") => new NextRequest(`http://localhost/api/contacts${scope}`);

beforeEach(() => {
  vi.resetAllMocks();
  mock.contacts.mockResolvedValue(new Map([["contact", { alias: "Saved alias", updatedAt: updatedAt.toISOString() }]]));
  mock.conversations.mockResolvedValue([conversation("duplicate", "contact"), conversation("chat", "peer"), conversation("inactive", "inactive-peer")]);
  mock.privacy.mockImplementation(async (id: string) => ({ hideUsername: id === "peer" }));
});

it("unions contacts and authenticated visible direct chats, using only eligible IDs and hiding private usernames", async () => {
  mock.contacts.mockResolvedValue(new Map([["viewer", { alias: "Self" }], ["contact", { alias: "Saved alias", updatedAt: updatedAt.toISOString() }]]));
  mock.users.mockResolvedValue([row("contact"), row("peer"), row("inactive-peer")]);
  const res = await GET(request("?acquaintances=true"));
  expect(res.status).toBe(200);
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  expect(mock.conversations).toHaveBeenCalledWith(expect.objectContaining({ where: {
    type: "direct", participants: { some: { userId: "viewer" } }, messages: { some: {} },
  } }));
  expect(mock.users).toHaveBeenCalledWith(expect.objectContaining({ where: {
    id: { in: ["contact", "peer", "inactive-peer"] }, isBot: false, isSystemAccount: false,
  } }));
  expect((await res.json()).data.contacts).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "contact", alias: "Saved alias", link: "contact_link" }),
    expect.objectContaining({ id: "peer", link: "" }),
    expect.objectContaining({ id: "inactive-peer", link: "inactive-peer_link" }),
  ]));
});

it("keeps the normal contacts API limited to saved contacts", async () => {
  mock.users.mockResolvedValue([row("contact")]);
  const res = await GET(request());
  expect(res.status).toBe(200);
  expect(mock.conversations).not.toHaveBeenCalled();
  expect((await res.json()).data.contacts.map(({ id }: { id: string }) => id)).toEqual(["contact"]);
});
