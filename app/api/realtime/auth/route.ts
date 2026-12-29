import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { requireUserFromRequest } from "@/lib/server/auth";
import { verifyCsrf } from "@/lib/server/csrf";
import { jsonOk, jsonError, HttpError } from "@/lib/server/http";
import { redis } from "@/lib/server/redis";
import { readJsonBody } from "@/lib/server/request-body";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { otherSessions } from "@/lib/server/connected-accounts";

export async function POST(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user, sessionId } = await requireUserFromRequest(req);
    const { userId } = z.object({ userId: z.string().min(1).max(128) }).parse(await readJsonBody(req, 1024));
    if (userId !== user.id) throw new HttpError(409, "Account changed");
    await enforceRateLimit({ key: `realtime:ticket:${sessionId}`, limit: 120, windowSeconds: 60 });
    const ticket = randomBytes(32).toString("base64url");
    const [secondary, third] = (await otherSessions(req)).filter(s => s.data.userId !== userId)
      .map(s => ({ userId: s.data.userId, sessionId: s.sessionId }));
    await redis.set(`realtime:v1:ticket:${ticket}`, JSON.stringify({ userId, sessionId,
      secondary, third }), "EX", 30);
    const res = jsonOk({ ticket, sessionId, url: "/realtime/ws" });
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (error) { return jsonError(error); }
}
