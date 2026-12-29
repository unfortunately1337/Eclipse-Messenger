import { beforeEach, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({ store: new Map<string, string>(), expiry: new Map<string, number>(), events: vi.fn(), audit: vi.fn(), rows: [] as Array<{ id: string; senderId: string; systemPayload: unknown; createdAt: Date }>, update: vi.fn() }));
vi.mock("./redis", async () => {
  const { memorySecuritySession } = await import("./session-security-state");
  return { redis: { get: async (key: string) => f.store.get(key) ?? null, mget: async (...keys: string[]) => keys.map(key => f.store.get(key) ?? null), ttl: async () => 86400, securitySession: async (command: Parameters<typeof memorySecuritySession>[2]) => memorySecuritySession(f.store, f.expiry, command) } };
});
vi.mock("./session", () => ({
  listSessionsForUser: async (userId: string) => [...f.store].filter(([key, value]) => key.startsWith("session:") && JSON.parse(value).userId === userId).map(([key, value]) => ({ sessionId: key.slice(8), data: JSON.parse(value) })),
  getSessionSecurityRestriction: (data: { securityRestrictedUntil?: string | null }) => data.securityRestrictedUntil && Date.parse(data.securityRestrictedUntil) > Date.now() ? { restrictedUntil: data.securityRestrictedUntil } : null,
}));
vi.mock("./prisma", () => ({ prisma: { $transaction: async (work: (tx: unknown) => unknown) => work({ $executeRaw: async () => 0 }), message: { findMany: async () => f.rows, updateMany: f.update } } }));
vi.mock("./eclipse-bot", () => ({ sendEclipseSystemMessage: f.audit }));
vi.mock("./chat-list", () => ({ invalidateChatListPayloadCache: vi.fn() }));
vi.mock("./realtime", () => ({ triggerRealtimeEvent: f.events, userPrivateChannel: (id: string) => id }));
import { pendingLoginReviews, reviewLoginSession } from "./login-security";
import { memorySecuritySession } from "./session-security-state";
import { publicSessionId } from "./session-identifiers";
const create = (sessionId: string, userId = "alice") => memorySecuritySession(f.store, f.expiry, { op: "register", userId, sessionId, ttl: 86400, now: Date.now(), createdAt: new Date().toISOString(), restrictedUntil: new Date(Date.now() + 86400_000).toISOString(), userAgent: "Test", ip: null }).data!;
beforeEach(() => {
  vi.clearAllMocks(); f.store.clear(); f.expiry.clear(); f.rows.length = 0;
  create("first"); create("second"); create("third"); create("foreign", "bob");
  f.update.mockResolvedValue({ count: 1 }); f.audit.mockResolvedValue({ id: "audit" }); f.events.mockResolvedValue(undefined);
});
it("shows pending logins only on older trusted devices and exposes no bearer tokens", async () => {
  const first = JSON.parse(f.store.get("session:first")!);
  const pending = await pendingLoginReviews("alice", "first", first);
  expect(pending.map(item => item.sessionId).sort()).toEqual([publicSessionId("second"), publicSessionId("third")].sort());
  expect(await pendingLoginReviews("alice", "second", JSON.parse(f.store.get("session:second")!))).toEqual([]);
});
it("rejects raw, foreign, self and backwards device targets", async () => {
  await expect(reviewLoginSession("alice", "first", "second", "reject")).rejects.toMatchObject({ status: 400 });
  await expect(reviewLoginSession("alice", "first", publicSessionId("foreign"), "reject")).rejects.toMatchObject({ status: 410 });
  await expect(reviewLoginSession("alice", "first", publicSessionId("first"), "reject")).rejects.toMatchObject({ status: 403 });
  await expect(reviewLoginSession("alice", "second", publicSessionId("first"), "reject")).rejects.toMatchObject({ status: 403 });
  expect(f.audit).not.toHaveBeenCalled(); expect(f.store.has("session:foreign")).toBe(true);
});
it("acknowledges the login and immediately clears its security restriction", async () => {
  expect(await reviewLoginSession("alice", "first", publicSessionId("second"), "allow")).toMatchObject({ decision: "allow" });
  expect(JSON.parse(f.store.get("session:second")!).securityRestrictedUntil).toBeNull();
  expect(f.audit).not.toHaveBeenCalled();
  expect((await pendingLoginReviews("alice", "first", JSON.parse(f.store.get("session:first")!))).map(item => item.sessionId)).toEqual([publicSessionId("third")]);
});
it("terminates only the notified session and sanitizes a legacy notification", async () => {
  f.rows.push({ id: "notice", senderId: "eclipse", createdAt: new Date(1000), systemPayload: { title: "Новый вход", body: "", eventType: "new_login", metadata: { sessionId: "second" }, actions: [{ id: "legacy", action: "terminate_sessions", label: "All" }] } });
  await reviewLoginSession("alice", "first", publicSessionId("second"), "terminate");
  expect(f.store.has("session:second")).toBe(false); expect(f.store.has("session:third")).toBe(true);
  expect(f.update.mock.calls[0][0].data.systemPayload).toMatchObject({ actions: [], metadata: { sessionId: publicSessionId("second"), loginReview: "terminate" } });
  const edits = f.events.mock.calls.map(([event]) => event).filter(event => event.name === "message:edited");
  expect(edits[0].data.createdAt).toBe(new Date(1000).toISOString());
  expect(JSON.stringify(f.events.mock.calls)).not.toContain('"sessionId":"second"');
});
it("makes rejection idempotent and permits recovery after the audit message initially fails", async () => {
  f.audit.mockRejectedValueOnce(new Error("temporary database failure"));
  await expect(reviewLoginSession("alice", "first", publicSessionId("second"), "reject")).rejects.toThrow("temporary database");
  const retry = await reviewLoginSession("alice", "first", publicSessionId("second"), "reject");
  expect(retry.decision).toBe("reject"); expect(retry.restrictedForSeconds).toBe(86400);
  expect(f.audit.mock.calls[0][0].messageId).toBe(f.audit.mock.calls[1][0].messageId);
  expect(f.store.has("session:second")).toBe(false);
});
it("does not restore a termination button from a late acknowledgement", async () => {
  f.rows.push({ id: "notice", senderId: "eclipse", createdAt: new Date(), systemPayload: { title: "Новый вход", body: "", eventType: "new_login", metadata: { sessionId: publicSessionId("second"), loginReview: "reject" }, actions: [] } });
  await reviewLoginSession("alice", "first", publicSessionId("second"), "allow");
  expect(f.update).not.toHaveBeenCalled();
});
