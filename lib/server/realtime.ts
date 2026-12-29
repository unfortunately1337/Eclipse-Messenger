import { randomUUID } from "node:crypto";
import { redis } from "./redis";

/** Recipients must already be authorized by the business operation. */
export function userPrivateChannel(userId: string) { return `private-user-${userId}`; }

export async function triggerRealtimeEvent(params: { channel: string; name: string; data: Record<string, unknown> }) {
  return triggerRealtimeChannels({ channels: [params.channel], name: params.name, data: params.data });
}

export async function triggerRealtimeChannels(params: { channels: string[]; name: string; data: Record<string, unknown> }) {
  const users = [...new Set(params.channels.map(channel => {
    if (!/^private-user-[A-Za-z0-9_:-]{1,128}$/.test(channel)) throw new Error("Invalid realtime recipient");
    return channel.slice("private-user-".length);
  }))];
  if (!users.length) return;
  if (!/^[a-z][a-z0-9:-]{1,80}$/.test(params.name)) throw new Error("Invalid realtime event");
  let data = params.data;
  if ((params.name === "message:new" || params.name === "message:edited") && Buffer.byteLength(JSON.stringify(data)) >= 10_240) {
    data = { ...data };
    for (const field of ["text", "cipherText", "iv", "encryptedKey", "systemPayload"]) delete data[field];
    if (params.name === "message:edited") data.refresh = true;
  }
  const volatile = /^(typing|recording|sending):update$/.test(params.name);
  const envelope = JSON.stringify({ id: randomUUID(), name: params.name, data, at: Date.now(),
    ...(volatile ? { expiresAt: Date.now() + (params.name === "sending:update" ? 12000 : 5000) } : {}) });
  if (Buffer.byteLength(envelope) > 256 * 1024) throw new Error("Realtime event too large");
  const failures: unknown[] = [];
  for (let index = 0; index < users.length; index += 100) {
    try { await redis.appendRealtime(users.slice(index, index + 100), envelope); }
    catch (error) { failures.push(error); }
  }
  if (failures.length) throw new AggregateError(failures, "Realtime delivery failed");
}
