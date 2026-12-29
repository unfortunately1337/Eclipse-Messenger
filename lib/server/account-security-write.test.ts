import { beforeEach, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({ values: new Map<string, string>(), order: [] as string[], offline: false }));
vi.mock("./redis", () => ({ redis: {
  get: async (key: string) => { if (fixture.offline) throw new Error("offline"); return fixture.values.get(key) ?? null; },
  ttl: async () => 86400,
} }));
vi.mock("./prisma", () => ({ prisma: { $transaction: async (work: (tx: unknown) => unknown) => work({ $executeRaw: async () => { fixture.order.push("lock"); } }) } }));
vi.mock("./eclipse-bot", () => ({ notifyEclipseNewLogin: vi.fn() }));
vi.mock("./realtime", () => ({ triggerRealtimeEvent: vi.fn(), userPrivateChannel: (value: string) => value }));
import { withAccountSecurityWrite } from "./account-security-write";
import { accountLockKey, memorySecuritySession } from "./session-security-state";
import { publicSessionId } from "./session-identifiers";
const first = { userId: "alice", createdAt: new Date(0).toISOString(), securityRestrictedUntil: null, securityOrder: 1 };
const second = { ...first, securityOrder: 2, loginReviewRequired: true, securityRestrictedUntil: new Date(Date.now() + 86400_000).toISOString() };
beforeEach(() => { fixture.values.clear(); fixture.order.length = 0; fixture.offline = false; fixture.values.set("session:first", JSON.stringify(first)); fixture.values.set("session:second", JSON.stringify(second)); });
it("checks the current session after taking the database lock and then performs the write", async () => {
  await withAccountSecurityWrite("alice", "first", async () => { fixture.order.push("write"); }, true);
  expect(fixture.order).toEqual(["lock", "write"]);
});
it("blocks password, 2FA and other-device revocation on a restricted new session", async () => {
  const work = vi.fn(); await expect(withAccountSecurityWrite("alice", "second", work, true)).rejects.toMatchObject({ status: 423 }); expect(work).not.toHaveBeenCalled();
});
it("allows sensitive writes immediately after acknowledgement without logging in again", async () => {
  memorySecuritySession(fixture.values, new Map(), { op: "review", userId: "alice", actorId: "first", sessionId: "second", publicId: publicSessionId("second"), decision: "allow", now: Date.now(), ttl: 86400, restrictedAt: new Date().toISOString(), restrictedUntil: new Date(Date.now() + 86400_000).toISOString() });
  const work = vi.fn().mockResolvedValue("saved"); expect(await withAccountSecurityWrite("alice", "second", work, true)).toBe("saved");
});
it("automatically unlocks a device after the 24-hour restriction expires", async () => {
  fixture.values.set("session:second", JSON.stringify({ ...second, securityRestrictedUntil: new Date(Date.now() - 1).toISOString() }));
  const work = vi.fn(); await withAccountSecurityWrite("alice", "second", work, true); expect(work).toHaveBeenCalledOnce();
});
it("allows only the incident owner to mutate settings; email reset cannot bypass the freeze", async () => {
  fixture.values.set(accountLockKey("alice"), JSON.stringify({ ownerSessionId: "first", restrictedAt: new Date().toISOString() }));
  const work = vi.fn();
  await expect(withAccountSecurityWrite("alice", "second", work)).rejects.toMatchObject({ status: 423 });
  await expect(withAccountSecurityWrite("alice", null, work)).rejects.toMatchObject({ status: 423 });
  expect(work).not.toHaveBeenCalled(); await withAccountSecurityWrite("alice", "first", work, true); expect(work).toHaveBeenCalledOnce();
});
it("rejects revoked devices and public handles presented as bearer tokens", async () => {
  const work = vi.fn(); fixture.values.delete("session:second");
  await expect(withAccountSecurityWrite("alice", "second", work)).rejects.toMatchObject({ status: 401 });
  await expect(withAccountSecurityWrite("alice", publicSessionId("first"), work)).rejects.toMatchObject({ status: 401 });
  expect(work).not.toHaveBeenCalled();
});
it("fails closed when the authoritative store cannot be read", async () => {
  fixture.offline = true; const work = vi.fn(); await expect(withAccountSecurityWrite("alice", "first", work)).rejects.toThrow("offline"); expect(work).not.toHaveBeenCalled();
});
