import { NextRequest } from "next/server";
import { z } from "zod";
import { requireUserFromRequest } from "@/lib/server/auth";
import { ensureCsrfCookie, verifyCsrf } from "@/lib/server/csrf";
import { applyCors, handleOptions, jsonError, jsonOk } from "@/lib/server/http";
import { readJsonBody } from "@/lib/server/request-body";
import { pendingLoginReviews, reviewLoginSession } from "@/lib/server/login-security";
import { getAccountLoginRestriction } from "@/lib/server/account-security";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { publicSessionId } from "@/lib/server/session-identifiers";
const schema = z.object({ sessionId: z.string().min(1).max(128), decision: z.enum(["allow", "terminate", "reject"]) }).strict();
export async function GET(req: NextRequest) {
  try {
    const { user, sessionId, sessionData } = await requireUserFromRequest(req);
    const restriction = await getAccountLoginRestriction(user.id);
    const res = jsonOk({ currentSessionId: publicSessionId(sessionId), pending: await pendingLoginReviews(user.id, sessionId, sessionData), restriction: restriction ? { restrictedUntil: restriction.restrictedUntil, canManage: restriction.ownerSessionId === sessionId } : null });
    res.headers.set("Cache-Control", "no-store"); ensureCsrfCookie(req, res); return applyCors(req, res);
  } catch (error) { return applyCors(req, jsonError(error)); }
}
export async function POST(req: NextRequest) {
  try {
    verifyCsrf(req); const { user, sessionId } = await requireUserFromRequest(req), body = schema.parse(await readJsonBody(req, 4096));
    await enforceRateLimit({ key: `security:login-review:${user.id}:${sessionId}`, limit: 30, windowSeconds: 60 });
    const res = jsonOk(await reviewLoginSession(user.id, sessionId, body.sessionId, body.decision));
    ensureCsrfCookie(req, res); return applyCors(req, res);
  } catch (error) { return applyCors(req, jsonError(error)); }
}
export function OPTIONS(req: NextRequest) { return handleOptions(req); }
