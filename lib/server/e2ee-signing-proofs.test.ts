import { beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ values: new Map<string, string>(), sets: new Map<string, Set<string>>(), chat: vi.fn(), rate: vi.fn(), hint: vi.fn() }));
vi.mock("./prisma", () => ({ prisma: { user: { findUnique: async () => ({ id: "bob" }) }, secretChat: { findUnique: state.chat } } }));
vi.mock("./rate-limit", () => ({ enforceRateLimit: state.rate }));
vi.mock("./realtime", () => ({ triggerRealtimeEvent: state.hint, userPrivateChannel: (id: string) => `private-user-${id}` }));
vi.mock("./redis", () => ({ redis: {
  get: async (key: string) => state.values.get(key) ?? null,
  mget: async (...keys: string[]) => keys.map(key => state.values.get(key) ?? null),
  setIfAbsent: async (key: string, value: string) => { if (state.values.has(key)) return false; state.values.set(key, value); return true; },
  compareAndSet: async (key: string, expected: string, value: string) => { if (state.values.get(key) !== expected) return false; state.values.set(key, value); return true; },
  sadd: async (key: string, value: string) => { const set = state.sets.get(key) ?? new Set<string>(); set.add(value); state.sets.set(key, set); },
  smembers: async (key: string) => [...(state.sets.get(key) ?? [])],
  srem: async (key: string, value: string) => state.sets.get(key)?.delete(value), expire: async () => 1,
} }));
import { answerSigningChallenge, listSigningChallenges, readSigningProofs, submitSigningChallenge } from "./e2ee-signing-proofs";
const cipher = () => ({ id: crypto.randomUUID(), requesterId: "alice", subjectId: "bob", scopeId: "account", rsaFingerprint: "a".repeat(64), signingFingerprint: "b".repeat(64), iv: "A".repeat(16), cipherText: "A".repeat(24), encryptedKey: "A".repeat(344), expiresAt: Date.now() + 120_000 });
beforeEach(() => {
  vi.resetAllMocks(); state.values.clear(); state.sets.clear(); state.hint.mockResolvedValue(undefined);
  state.chat.mockResolvedValue({ id: "chat", cryptoVersion: 2, isApproved: true, expiresAt: new Date(Date.now() + 60_000), participants: [
    { userId: "alice", acceptedSessionId: "alice-session" }, { userId: "bob", acceptedSessionId: "bob-session" },
  ] });
});
it("delivers encrypted challenges only to their subject and proof signatures only to the requester", async () => {
  const request = cipher(); await submitSigningChallenge("alice", "alice-session", request);
  expect(await listSigningChallenges("alice", "alice-session")).toEqual([]);
  expect(await listSigningChallenges("bob", "bob-session")).toEqual([request]);
  await expect(answerSigningChallenge("attacker", "session", request.id, "A".repeat(86) + "==")).rejects.toMatchObject({ status: 403 });
  await answerSigningChallenge("bob", "bob-session", request.id, "A".repeat(86) + "==");
  expect(await readSigningProofs("attacker", [request.id])).toEqual([]);
  expect(await readSigningProofs("alice", [request.id])).toEqual([{ id: request.id, signature: "A".repeat(86) + "==" }]);
});
it("rejects requester impersonation, nonce-ID replacement, expired requests and changing an answered proof", async () => {
  const request = cipher();
  await expect(submitSigningChallenge("attacker", "session", request)).rejects.toMatchObject({ status: 403 });
  await expect(submitSigningChallenge("alice", "session", { ...request, expiresAt: Date.now() - 1 })).rejects.toMatchObject({ status: 400 });
  await submitSigningChallenge("alice", "session", request);
  await expect(submitSigningChallenge("alice", "session", { ...request, cipherText: "B".repeat(24) })).rejects.toMatchObject({ status: 409 });
  await answerSigningChallenge("bob", "session", request.id, "A".repeat(86) + "==");
  await expect(answerSigningChallenge("bob", "session", request.id, "B".repeat(86) + "==")).rejects.toMatchObject({ status: 409 });
});
it("keeps secret-device enrollment bound to the approved sessions", async () => {
  const request = { ...cipher(), scopeId: "secret:chat" };
  await expect(submitSigningChallenge("alice", "different-device", request)).rejects.toMatchObject({ status: 403 });
  await submitSigningChallenge("alice", "alice-session", request);
  expect(await listSigningChallenges("bob", "different-device")).toEqual([]);
  expect(await listSigningChallenges("bob", "bob-session")).toEqual([request]);
  await expect(answerSigningChallenge("bob", "different-device", request.id, "A".repeat(86) + "==")).rejects.toMatchObject({ status: 403 });
});
