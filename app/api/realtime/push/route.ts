import { NextRequest } from "next/server";
import { z } from "zod";
import { requireUserFromRequest } from "@/lib/server/auth";
import { verifyCsrf } from "@/lib/server/csrf";
import { jsonOk, jsonError, HttpError } from "@/lib/server/http";
import { readJsonBody } from "@/lib/server/request-body";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { pushSubscriptionSchema, storePushSubscription } from "@/lib/server/push-subscriptions";
import { redis } from "@/lib/server/redis";

export async function GET() {
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY?.trim();
  return jsonOk({ publicKey: publicKey || null });
}
export async function POST(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user, sessionId } = await requireUserFromRequest(req);
    await enforceRateLimit({ key: `realtime:push-register:${sessionId}`, limit: 30, windowSeconds: 60 });
    const body = z.object({ userId: z.string(), subscription: pushSubscriptionSchema, mutedChatIds: z.array(z.string().max(128)).max(1000).default([]) }).parse(await readJsonBody(req, 160 * 1024));
    if (body.userId !== user.id) throw new HttpError(409, "Account changed");
    return jsonOk({ id: await storePushSubscription(user.id, sessionId, body.subscription, body.mutedChatIds) });
  } catch (error) { return jsonError(error); }
}
export async function DELETE(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user, sessionId } = await requireUserFromRequest(req);
    const { id } = z.object({ id: z.string().regex(/^[a-f0-9]{64}$/) }).parse(await readJsonBody(req, 1024));
    const key = `realtime:v1:subscription:${user.id}:${id}`;
    const raw = await redis.get(key);
    if (raw && JSON.parse(raw).sessionId === sessionId) { await redis.del(key); await redis.srem(`realtime:v1:subscriptions:${user.id}`,id); }
    return jsonOk({ ok: true });
  } catch (error) { return jsonError(error); }
}
