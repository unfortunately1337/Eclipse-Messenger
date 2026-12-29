import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const fake = vi.hoisted(() => ({ sessions: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({
  requireUserFromRequest: async () => ({ user: { id: "fixture-user" }, sessionId: "fixture", sessionData: {} }),
}));
vi.mock("@/lib/server/csrf", () => ({ ensureCsrfCookie: vi.fn(), verifyCsrf: vi.fn() }));
vi.mock("@/lib/server/account-security-write", () => ({ withAccountSecurityWrite: vi.fn() }));
vi.mock("@/lib/server/session", () => ({
  getSessionSecurityRestriction: () => null,
  listSessionsForUser: fake.sessions,
}));
import { GET } from "./route";

it("returns only displayable recorded IP text for the authenticated account", async () => {
  const createdAt = "2026-03-01T10:00:00.000Z";
  const userAgent = "Synthetic browser metadata";
  fake.sessions.mockResolvedValue([
    { sessionId: "fixture", data: { createdAt, userAgent, ip: "::ffff:192.0.2.45" } },
    { sessionId: "fixture-6", data: { createdAt, userAgent, ip: "2001:db8::3" } },
    { sessionId: "fixture-unknown", data: { createdAt, userAgent, ip: "unknown" } },
  ]);
  const response = await GET(new NextRequest("https://eclipse.test/api/settings/sessions"));
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(fake.sessions).toHaveBeenCalledWith("fixture-user");
  const { sessions } = (await response.json()).data;
  expect(sessions.map(({ ip }: { ip: string | null }) => ip)).toEqual(["192.0.2.45", "2001:db8::3", null]);
  expect(sessions[0]).toMatchObject({ createdAt, userAgent });
});
