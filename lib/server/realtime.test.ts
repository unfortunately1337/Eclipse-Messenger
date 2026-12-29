import { beforeEach, expect, it, vi } from "vitest";
const append = vi.hoisted(() => vi.fn());
vi.mock("./redis", () => ({ redis: { appendRealtime: append } }));
import { triggerRealtimeEvent, triggerRealtimeChannels } from "./realtime";
beforeEach(() => append.mockReset().mockResolvedValue(undefined));
it("persists all authorized recipients once without any external HTTP provider", async () => {
  await triggerRealtimeChannels({ channels: [...Array.from({ length: 251 },(_,i)=>`private-user-${i}`),"private-user-0"], name:"channel:updated", data:{id:"community"} });
  expect(append.mock.calls.map(call=>call[0].length)).toEqual([100,100,51]);
  expect(new Set(append.mock.calls.flatMap(call=>call[0])).size).toBe(251);
  const envelopes = append.mock.calls.map(call=>JSON.parse(call[1]));
  expect(new Set(envelopes.map(e=>e.id)).size).toBe(1);
  expect(envelopes[0]).toMatchObject({name:"channel:updated",data:{id:"community"}});
});
it("attempts later recipients if a Redis batch fails and reports the failure", async () => {
  append.mockRejectedValueOnce(new Error("offline"));
  await expect(triggerRealtimeChannels({ channels:Array.from({length:501},(_,i)=>`private-user-${i}`),name:"channel:updated",data:{} })).rejects.toThrow("Realtime delivery failed");
  expect(append).toHaveBeenCalledTimes(6);
});
it("preserves routing for authenticated hydration of oversized messages", async () => {
  await triggerRealtimeEvent({channel:"private-user-recipient",name:"message:new",data:{id:"large",chatType:"group",groupLink:"group",senderId:"sender",text:"Я".repeat(7000),cipherText:"A".repeat(10000),iv:"iv",createdAt:"now"}});
  expect(JSON.parse(append.mock.calls[0][1]).data).toEqual({id:"large",chatType:"group",groupLink:"group",senderId:"sender",createdAt:"now"});
});
it("expires activity indicators instead of replaying stale typing after reconnect", async () => {
  await triggerRealtimeEvent({channel:"private-user-recipient",name:"typing:update",data:{isTyping:true}});
  const event=JSON.parse(append.mock.calls[0][1]);
  expect(event.expiresAt-event.at).toBeLessThanOrEqual(5001);
});
it("rejects invalid channels before persisting anything", async () => {
  await expect(triggerRealtimeEvent({channel:"private-other",name:"message:new",data:{}})).rejects.toThrow("recipient");
  expect(append).not.toHaveBeenCalled();
});
