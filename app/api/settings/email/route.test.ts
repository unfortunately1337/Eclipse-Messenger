import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { GET, PATCH, POST } from "./route";
import { HttpError } from "@/lib/server/http";

const fixture = vi.hoisted(() => ({
  sessionId: "device",
  codes: new Map<string, string>(),
  find: vi.fn(),
  findEmail: vi.fn(),
  update: vi.fn(),
  confirmedPassword: vi.fn(),
  totp: vi.fn(),
  send: vi.fn(),
  notify: vi.fn(),
  deferred: [] as Array<() => Promise<void>>,
}));

vi.mock("next/server", async importOriginal => ({
  ...await importOriginal<typeof import("next/server")>(),
  after: (task: () => Promise<void>) => { fixture.deferred.push(task); },
}));
vi.mock("@/lib/server/auth", () => ({
  invalidateUserCache: vi.fn(),
  requireUserFromRequest: async () => ({ user: { id: "owner" }, sessionId: fixture.sessionId, sessionData: {} }),
}));
vi.mock("@/lib/server/session", () => ({ assertSessionCanUseSensitiveSettings: vi.fn() }));
vi.mock("@/lib/server/csrf", () => ({ verifyCsrf: vi.fn(), ensureCsrfCookie: vi.fn() }));
vi.mock("@/lib/server/prisma", () => ({
  prisma: { user: { findUniqueOrThrow: fixture.find, findFirst: fixture.findEmail } },
}));
vi.mock("@/lib/server/account-security-write", () => ({
  withAccountSecurityWrite: async (_user: string, _session: string, work: (tx: unknown) => unknown) =>
    work({ user: { findUniqueOrThrow: fixture.find, update: fixture.update } }),
}));
vi.mock("@/lib/server/email", () => ({ sendEmailChangeCode: fixture.send, sendEmailChangedNotice: fixture.notify }));
vi.mock("@/lib/server/password-confirmation", () => ({ requireConfirmedSessionPassword: fixture.confirmedPassword }));
vi.mock("@/lib/server/totp", () => ({ decryptTotpSecret: (value: string) => value, verifyTotpToken: fixture.totp }));
vi.mock("@/lib/server/rate-limit", () => ({ enforceRateLimit: vi.fn() }));
vi.mock("@/lib/server/redis", () => ({
  redis: {
    get: async (key: string) => fixture.codes.get(key) ?? null,
    set: async (key: string, value: string) => fixture.codes.set(key, value),
    compareAndDelete: async (key: string, value: string) => fixture.codes.get(key) === value && fixture.codes.delete(key),
  },
}));

const account = { email: "old@example.test", passwordHash: "hash", twoFactorEnabled: true, twoFactorSecretEnc: "secret" };
const request = (method: "POST" | "PATCH", body: object) =>
  new NextRequest("http://localhost/api/settings/email", { method, body: JSON.stringify(body) });
const start = (totpCode?: string) => POST(request("POST", { email: "New@example.test", totpCode }));
const confirm = (challengeId: string, code: string) => PATCH(request("PATCH", { challengeId, code }));

async function sentChallenge() {
  const response = await start("123456");
  expect(response.status).toBe(200);
  const { data } = await response.json();
  return { id: data.challengeId as string, code: fixture.send.mock.lastCall![1] as string };
}

beforeEach(() => {
  vi.resetAllMocks();
  fixture.codes.clear();
  fixture.deferred.length = 0;
  fixture.sessionId = "device";
  fixture.find.mockResolvedValue(account);
  fixture.findEmail.mockResolvedValue(null);
  fixture.confirmedPassword.mockResolvedValue(account.passwordHash);
  fixture.totp.mockReturnValue(true);
  fixture.notify.mockResolvedValue(true);
});

it("requires enabled two-factor authentication before sending a code", async () => {
  expect((await start()).status).toBe(401);
  fixture.totp.mockReturnValue(false);
  expect((await start("123456")).status).toBe(401);
  expect(fixture.send).not.toHaveBeenCalled();
  expect(fixture.codes.size).toBe(0);
});

it("requires a current password confirmation before opening settings or requesting a code", async () => {
  fixture.find.mockResolvedValue({ ...account, twoFactorEnabled: false, twoFactorSecretEnc: null });
  fixture.confirmedPassword.mockRejectedValue(new HttpError(403, "Подтвердите текущий пароль ещё раз"));
  expect((await GET(new NextRequest("http://localhost/api/settings/email"))).status).toBe(403);
  expect((await start()).status).toBe(403);
  expect(fixture.send).not.toHaveBeenCalled();
  fixture.confirmedPassword.mockResolvedValue(account.passwordHash);
  expect((await start()).status).toBe(200);
  expect(fixture.totp).not.toHaveBeenCalled();
  expect(fixture.send).toHaveBeenCalledOnce();
});

it("uses the new mailbox only after a correct code from the same session", async () => {
  const { id, code } = await sentChallenge();
  fixture.sessionId = "other-device";
  expect((await confirm(id, code)).status).toBe(409);
  fixture.sessionId = "device";
  const wrongCode = code === "000000" ? "111111" : "000000";
  expect((await confirm(id, wrongCode)).status).toBe(401);
  expect(fixture.update).not.toHaveBeenCalled();
  expect((await confirm(id, code)).status).toBe(200);
  expect(fixture.update).toHaveBeenCalledWith({ where: { id: "owner" }, data: { email: "new@example.test", verified: true, emailChangedAt: expect.any(Date) } });
  expect(fixture.notify).not.toHaveBeenCalled();
  expect(fixture.deferred).toHaveLength(1);
  await fixture.deferred[0]();
  expect(fixture.notify).toHaveBeenCalledWith(account.email, expect.any(String));
  expect((await confirm(id, code)).status).toBe(409);
  expect(fixture.update).toHaveBeenCalledTimes(1);
});

it("exposes only the next available date and blocks a new request during the cooldown", async () => {
  const emailChangedAt = new Date();
  fixture.find.mockResolvedValue({ ...account, emailChangedAt });
  const response = await GET(new NextRequest("http://localhost/api/settings/email?availability=1"));
  expect((await response.json()).data).toEqual({ nextChangeAt: new Date(emailChangedAt.getTime() + 604_800_000).toISOString() });
  expect(fixture.confirmedPassword).not.toHaveBeenCalled();
  expect((await start("123456")).status).toBe(429);
  expect(fixture.send).not.toHaveBeenCalled();
  fixture.find.mockResolvedValue({ ...account, emailChangedAt: new Date(Date.now() - 604_800_001) });
  expect((await start("123456")).status).toBe(200);
});

it("blocks a code issued before another session changed the email", async () => {
  const { id, code } = await sentChallenge();
  fixture.find.mockResolvedValue({ ...account, email: "other@example.test", emailChangedAt: new Date() });
  expect((await confirm(id, code)).status).toBe(429);
  expect(fixture.update).not.toHaveBeenCalled();
});

it("rejects a pending change after the password or second factor changes", async () => {
  const { id, code } = await sentChallenge();
  fixture.find.mockResolvedValue({ ...account, twoFactorSecretEnc: "replaced" });
  expect((await confirm(id, code)).status).toBe(409);
  expect(fixture.update).not.toHaveBeenCalled();
  expect(fixture.notify).not.toHaveBeenCalled();
});

it("rejects an address claimed while the confirmation was pending", async () => {
  const { id, code } = await sentChallenge();
  fixture.update.mockRejectedValue({ code: "P2002" });
  expect((await confirm(id, code)).status).toBe(409);
  expect(fixture.notify).not.toHaveBeenCalled();
});
