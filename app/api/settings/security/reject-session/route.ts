import { NextRequest } from "next/server";
import { z } from "zod";
import { requireUserFromRequest } from "@/lib/server/auth";
import { ensureCsrfCookie, verifyCsrf } from "@/lib/server/csrf";
import { applyCors, handleOptions, jsonError, jsonOk } from "@/lib/server/http";
import { readJsonBody } from "@/lib/server/request-body";
import { reviewLoginSession } from "@/lib/server/login-security";
import { enforceRateLimit } from "@/lib/server/rate-limit";
const schema = z.object({ sessionId: z.string().min(1).max(128) }).strict();
export async function POST(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user, sessionId } = await requireUserFromRequest(req);
    const body = schema.parse(await readJsonBody(req, 4096));
    await enforceRateLimit({ key: 'security:login-review:' + user.id + ':' + sessionId, limit: 30, windowSeconds: 60 });
    const result = await reviewLoginSession(user.id, sessionId, body.sessionId, "reject");
    const res = jsonOk({ ...result, rejectedSessionId: result.sessionId, loginRestrictedForSeconds: result.restrictedForSeconds });
    ensureCsrfCookie(req, res); return applyCors(req, res);
  } catch (error) { return applyCors(req, jsonError(error)); }
}
export function OPTIONS(req: NextRequest) { return handleOptions(req); }
