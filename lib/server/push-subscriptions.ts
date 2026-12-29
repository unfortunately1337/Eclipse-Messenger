import { createHash } from "node:crypto";
import { z } from "zod";
import { redis } from "./redis";

const allowed = new Set(["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com", "push.services.mozilla.com"]);
export function allowedPushEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && !url.hash &&
      (allowed.has(url.hostname) || url.hostname.endsWith(".notify.windows.com"));
  } catch { return false; }
}
export const pushSubscriptionSchema = z.object({ endpoint: z.string().max(2048).refine(allowedPushEndpoint),
  keys: z.object({ p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}=?$/), auth: z.string().regex(/^[A-Za-z0-9_-]{22}={0,2}$/) }) });

export async function storePushSubscription(userId: string, sessionId: string, subscription: z.infer<typeof pushSubscriptionSchema>, mutedChatIds: string[] = []) {
  const id = createHash("sha256").update(subscription.endpoint).digest("hex");
  await redis.set(`realtime:v1:subscription:${userId}:${id}`, JSON.stringify({ userId, sessionId, subscription, mutedChatIds }), "EX", 60 * 60 * 24 * 30);
  await redis.sadd(`realtime:v1:subscriptions:${userId}`, id);
  await redis.expire(`realtime:v1:subscriptions:${userId}`, 60 * 60 * 24 * 31);
  return id;
}
