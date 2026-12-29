import { randomUUID } from "node:crypto";
import Redis from "ioredis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { memorySecuritySession, SECURITY_SESSION_SCRIPT, accountLockKey, loginReviewKey, type SecuritySessionCommand, type SecuritySessionData, type SecuritySessionResult, type LoginDecision } from "./session-security-state";
import { isOwnLogin, publicSessionId, publicSystemPayload } from "./session-identifiers";

// The integration URL is intentionally separate from the application's Redis.
// Supply a disposable Redis to run exactly the same suite against real Lua.
describe.each(["memory", ...(process.env.SESSION_SECURITY_TEST_REDIS_URL ? ["redis"] : [])])("session security (%s)", mode => {
  let user: string, now: number, store: Map<string, string>, expirations: Map<string, number>, remote: Redis | null;
  let execute: (command: SecuritySessionCommand) => Promise<SecuritySessionResult>;
  const registered: string[] = [];
  const id = (name: string) => `${user}:${name}`;
  const data = async (name: string) => { const raw = remote ? await remote.get(`session:${id(name)}`) : store.get(`session:${id(name)}`); return raw ? JSON.parse(raw) as SecuritySessionData : null; };
  const register = (name: string, owner = user) => {
    const sessionId = id(name); registered.push(sessionId);
    return execute({ op: "register", userId: owner, sessionId, now, ttl: 3600, createdAt: new Date(now).toISOString(), restrictedUntil: new Date(now + 86400_000).toISOString(), ip: null, userAgent: "Test device" });
  };
  const review = (actor: string, target: string, decision: LoginDecision) => execute({ op: "review", userId: user, actorId: id(actor), sessionId: id(target), publicId: publicSessionId(id(target)), now, ttl: 3600, restrictedAt: new Date(now).toISOString(), restrictedUntil: new Date(now + 86400_000).toISOString(), decision });
  beforeEach(() => {
    user = `qa-security-${randomUUID()}`; now = Date.now(); registered.length = 0;
    store = new Map(); expirations = new Map(); remote = mode === "redis" ? new Redis(process.env.SESSION_SECURITY_TEST_REDIS_URL!) : null;
    execute = async command => remote ? JSON.parse(String(await remote.eval(SECURITY_SESSION_SCRIPT, 0, JSON.stringify(command)))) as SecuritySessionResult : memorySecuritySession(store, expirations, command);
  });
  afterEach(async () => {
    if (remote) {
      await remote.del(...registered.map(sid => `session:${sid}`), ...registered.map(sid => loginReviewKey(user, publicSessionId(sid))), accountLockKey(user), `user:sessions:${user}`, `account:session-order:${user}`, `user:sessions:${user}:foreign`, `account:session-order:${user}:foreign`);
      await remote.quit();
    }
  });
  it("grants the first device immediate rights and restricts the second device for 24 hours", async () => {
    const first = await register("first"), second = await register("second");
    expect(first.data?.securityRestrictedUntil).toBeNull(); expect(first.data?.loginReviewRequired).toBe(false);
    expect(second.existingCount).toBe(1); expect(second.data?.securityRestrictedUntil).toBe(new Date(now + 86400_000).toISOString());
    expect(second.data?.securityOrder).toBeGreaterThan(first.data!.securityOrder!);
  });
  it("grants all sensitive permissions immediately after an older device confirms the login", async () => {
    await register("first"); await register("second");
    expect(await review("first", "second", "allow")).toMatchObject({ code: "ok", changed: true });
    expect(await data("second")).toMatchObject({ securityRestrictedUntil: null, loginReviewRequired: false });
    expect(await review("first", "second", "allow")).toMatchObject({ code: "ok", changed: false });
    await register("third"); expect((await review("second", "third", "allow")).code).toBe("ok");
  });
  it("does not let restricted devices confirm each other or terminate an older session", async () => {
    await register("first"); await register("second"); await register("third");
    expect((await review("second", "third", "allow")).code).toBe("forbidden");
    expect((await review("second", "first", "terminate")).code).toBe("forbidden");
    expect((await review("second", "second", "reject")).code).toBe("self");
    expect(await data("first")).not.toBeNull();
  });
  it("unlocks an ignored device after 24 hours without requiring acknowledgement", async () => {
    await register("first"); await register("second"); now += 86400_001;
    await register("third"); expect((await review("second", "third", "allow")).code).toBe("ok");
  });
  it("revokes only the suspect device and preserves a single trusted incident owner", async () => {
    await register("first"); await register("second"); await register("third");
    await review("first", "second", "allow");
    const rejection = await review("first", "third", "reject");
    expect(rejection.code).toBe("ok"); expect(rejection.lock?.ownerSessionId).toBe(id("first"));
    expect(await data("third")).toBeNull(); expect(await data("second")).not.toBeNull();
    expect((await register("new-login")).code).toBe("locked");
    expect((await review("second", "third", "reject")).code).toBe("locked");
    now += 5000;
    const retry = await review("first", "third", "reject");
    expect(retry.changed).toBe(false); expect(retry.lock?.restrictedUntil).toBe(rejection.lock?.restrictedUntil);
  });
  it("does not freeze new logins for the single terminate-session action", async () => {
    await register("first"); await register("second"); await register("third");
    expect((await review("first", "second", "terminate")).code).toBe("ok");
    expect(await data("second")).toBeNull(); expect(await data("third")).not.toBeNull();
    expect((await register("fourth")).code).toBe("ok");
  });
  it("rejects another account's device and missing actors without changing sessions", async () => {
    await register("first"); await register("foreign", `${user}:foreign`);
    expect((await review("first", "foreign", "reject")).code).toBe("forbidden");
    expect((await review("missing", "first", "reject")).code).toBe("forbidden");
    expect(await data("foreign")).not.toBeNull();
  });
  it("never resurrects revoked sessions or overwrites confirmation during a last-seen update", async () => {
    await register("first"); await register("second");
    await Promise.all([review("first", "second", "allow"), execute({ op: "touch", userId: user, sessionId: id("second"), seenAt: new Date(now).toISOString(), ttl: 3600 })]);
    expect((await data("second"))?.securityRestrictedUntil).toBeNull();
    await review("first", "second", "terminate");
    expect((await execute({ op: "touch", userId: user, sessionId: id("second"), seenAt: new Date(now).toISOString(), ttl: 3600 })).code).toBe("missing");
    expect(await data("second")).toBeNull();
  });
  it("arbitrates simultaneous rejection and login atomically", async () => {
    await register("first"); await register("second");
    const [rejection] = await Promise.all([review("first", "second", "reject"), register("racing")]);
    expect(rejection.code).toBe("ok"); expect((await register("after-freeze")).code).toBe("locked");
    expect(await data("second")).toBeNull();
  });
});

it("exposes only irreversible device handles, including legacy login notifications", () => {
  const token = randomUUID(), publicId = publicSessionId(token);
  expect(publicId).not.toContain(token); expect(publicSessionId(publicId)).toBe(publicId);
  const payload = { title: "Новый вход", body: "", eventType: "new_login" as const, metadata: { sessionId: token } };
  expect(publicSystemPayload(payload).metadata.sessionId).toBe(publicId);
  expect(isOwnLogin(payload, token)).toBe(true); expect(isOwnLogin(publicSystemPayload(payload), token)).toBe(true);
  expect(isOwnLogin(payload, randomUUID())).toBe(false);
});
