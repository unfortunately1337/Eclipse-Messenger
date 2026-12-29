import { beforeEach, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({visible:vi.fn(),enqueue:vi.fn()}));
vi.mock("./notification-view",()=>({isNotificationChatVisible:mocks.visible}));
vi.mock("./redis",()=>({redis:{enqueuePush:mocks.enqueue}}));
import { publishMessagePush, publishCallPush } from "./web-push";
import { allowedPushEndpoint, pushSubscriptionSchema } from "./push-subscriptions";
const payload={messageId:"message",chatId:"alice",senderId:"sender",senderName:"Alice",text:"secret plaintext",cipherText:"A".repeat(10000),createdAt:new Date().toISOString()};
beforeEach(()=>{mocks.visible.mockReset().mockResolvedValue(false);mocks.enqueue.mockReset().mockResolvedValue(undefined);});
it("suppresses push across devices reading this chat",async()=>{mocks.visible.mockResolvedValue(true);await publishMessagePush("reader",payload);expect(mocks.enqueue).not.toHaveBeenCalled();});
it("queues a compact wakeup without copying plaintext or oversized encryption envelopes",async()=>{
  await publishMessagePush("reader",payload);const raw=mocks.enqueue.mock.calls[0][0];
  expect(raw).not.toContain("secret plaintext");expect(raw).not.toContain("cipherText");expect(Buffer.byteLength(raw)).toBeLessThan(3052);
  expect(JSON.parse(raw).data).toMatchObject({messageId:"message",recipientId:"reader"});
});
it("does not silently acknowledge a failed durable queue",async()=>{mocks.enqueue.mockRejectedValueOnce(new Error("offline"));await expect(publishMessagePush("reader",payload)).rejects.toThrow("offline");});
it("retains call expiry for ringing while allowing closed notifications to clear an old ring",async()=>{
  await publishCallPush("reader",{callId:"call",state:"ringing",expiresAt:123});expect(JSON.parse(mocks.enqueue.mock.calls[0][0]).expiresAt).toBe(123);
  await publishCallPush("reader",{callId:"call",state:"closed",expiresAt:123});expect(JSON.parse(mocks.enqueue.mock.calls[1][0]).expiresAt).toBeGreaterThan(Date.now());
});
it("rejects arbitrary HTTP/internal push endpoints and malformed browser keys",()=>{
  for(const endpoint of ["http://fcm.googleapis.com/x","https://127.0.0.1/x","https://fcm.googleapis.com.evil.test/x","https://user@fcm.googleapis.com/x","https://fcm.googleapis.com:8443/x"] )expect(allowedPushEndpoint(endpoint)).toBe(false);
  expect(allowedPushEndpoint("https://fcm.googleapis.com/fcm/send/x")).toBe(true);
  expect(pushSubscriptionSchema.safeParse({endpoint:"https://fcm.googleapis.com/x",keys:{p256dh:"bad",auth:"bad"}}).success).toBe(false);
});
