import { createHmac } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createMessageInCore, type MessageCoreInput } from "./message-core";

const key = "ab".repeat(32);
const input: MessageCoreInput = { kind: "direct", scopeId: "chat", senderId: "alice", peerId: "bob", messageId: "stable-message-id", cipherText: "opaque-envelope", iv: "iv", encryptedKeyForSender: "sender-key", encryptedKeyForRecipient: "recipient-key", replyToMessageId: null };
const reply = (extra = {}) => Response.json({ ok: true, message: { id: input.messageId, senderId: "alice", cipherText: input.cipherText, iv: input.iv, encryptedKeyForSender: input.encryptedKeyForSender, replyToMessageId: null, createdAt: "2026-11-23T08:00:00.000Z", ...extra } });
beforeEach(() => { vi.stubEnv("MESSAGE_CORE_URL", "http://message-core:3012"); vi.stubEnv("MESSAGE_CORE_AUTH_KEY", key); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("uses compatibility mode only when no Rust endpoint was configured", async () => {
  vi.stubEnv("MESSAGE_CORE_URL", ""); const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
  expect(await createMessageInCore(input, "session")).toBeNull(); expect(fetcher).not.toHaveBeenCalled();
});
it("signs exact command bytes with an isolated protocol domain and retains UTC dates", async () => {
  const fetcher = vi.fn(async (url: URL, request: RequestInit) => {
    expect(url.href).toBe("http://message-core:3012/internal/messages/create");
    const body = String(request.body), command = JSON.parse(body);
    expect(command).toMatchObject({ userId: "alice", sessionId: "session", message: input });
    expect(command.nonce).toMatch(/^[a-f\d-]{36}$/); expect(request.redirect).toBe("error");
    expect((request.headers as Record<string, string>)["X-Eclipse-Core-Signature"])
      .toBe(createHmac("sha256", Buffer.from(key, "hex")).update("eclipse:message-core:v1:").update(body).digest("hex"));
    return reply();
  });
  vi.stubGlobal("fetch", fetcher);
  const result = await createMessageInCore(input, "session");
  expect(result?.createdAt.toISOString()).toBe("2026-11-23T08:00:00.000Z"); expect(fetcher).toHaveBeenCalledOnce();
});
it.each([new TypeError("connection lost after commit"), new DOMException("timeout", "TimeoutError")])("never retries or falls back after an uncertain write", async error => {
  const fetcher = vi.fn().mockRejectedValue(error); vi.stubGlobal("fetch", fetcher);
  await expect(createMessageInCore(input, "session")).rejects.toMatchObject({ status: 503 });
  expect(fetcher).toHaveBeenCalledOnce();
});
it.each([401, 403, 409, 503])("preserves rejection status %s without sending through a second path", async status => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ ok: false }, { status })); vi.stubGlobal("fetch", fetcher);
  await expect(createMessageInCore(input, "session")).rejects.toMatchObject({ status }); expect(fetcher).toHaveBeenCalledOnce();
});
it.each([{ id: "other" }, { senderId: "bob" }, { cipherText: "changed" }, { encryptedKeyForSender: "changed" }, { createdAt: "2026-11-23T08:00:00" }])("rejects mismatched or ambiguous response fields", async extra => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(() => reply(extra)));
  await expect(createMessageInCore(input, "session")).rejects.toMatchObject({ status: 503 });
});
it("fails closed if the core URL or signing key is misconfigured", async () => {
  const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
  vi.stubEnv("MESSAGE_CORE_AUTH_KEY", ""); await expect(createMessageInCore(input, "session")).rejects.toMatchObject({ status: 503 });
  vi.stubEnv("MESSAGE_CORE_URL", "http://user:secret@message-core:3012"); await expect(createMessageInCore(input, "session")).rejects.toMatchObject({ status: 503 });
  expect(fetcher).not.toHaveBeenCalled();
});
