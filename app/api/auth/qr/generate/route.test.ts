import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock("@/lib/server/redis", () => ({ redis: { set: fake.set } }));
vi.mock("@/lib/server/csrf", () => ({ verifyCsrf: vi.fn(), ensureCsrfCookie: vi.fn() }));
vi.mock("@/lib/server/rate-limit", () => ({ enforceRateLimit: vi.fn() }));
vi.mock("@/lib/server/qr-login-owner", () => ({ createQrOwner: () => "browser-owner" }));
import { POST } from "./route";

it("records the requesting browser's device metadata with its pending QR", async () => {
  const response = await POST(new NextRequest("https://eclpse.ru/api/auth/qr/generate", { method: "POST", headers: { "user-agent": "Windows Chrome", "x-forwarded-for": "203.0.113.20, 192.0.2.10" } }));
  expect(response.status).toBe(200);
  const [key, value, expiration, ttl] = fake.set.mock.calls[0];
  expect(key).toMatch(/^qr-login-token:/);
  expect(JSON.parse(value)).toEqual({ status: "pending", ownerHash: "browser-owner", loginDevice: { userAgent: "Windows Chrome", ip: "203.0.113.20" } });
  expect([expiration, ttl]).toEqual(["EX", 300]);
});
