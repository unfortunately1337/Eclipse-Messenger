import { NextRequest } from "next/server";
import { z } from "zod";
import { requireUserFromRequest } from "@/lib/server/auth";
import { ensureCsrfCookie, verifyCsrf } from "@/lib/server/csrf";
import { applyCors, handleOptions, jsonError, jsonOk } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { readJsonBody } from "@/lib/server/request-body";
import { readSigningCertificate, saveSigningCertificate } from "@/lib/server/e2ee-signing-certificates";

export function OPTIONS(req: NextRequest) { return handleOptions(req); }
export async function GET(req: NextRequest) {
  try {
    await requireUserFromRequest(req);
    const query = req.nextUrl.searchParams;
    const userId = z.string().min(1).max(128).parse(query.get("subjectId"));
    const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
    const certificate = await readSigningCertificate(userId, fingerprint.parse(query.get("rsa")), fingerprint.parse(query.get("signing")));
    return applyCors(req, jsonOk({ certificate }));
  } catch (error) { return applyCors(req, jsonError(error)); }
}
export async function POST(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user } = await requireUserFromRequest(req);
    await enforceRateLimit({ key: `e2ee:certificate:${user.id}`, limit: 120, windowSeconds: 60 });
    await saveSigningCertificate(user.id, await readJsonBody(req, 8192));
    const response = jsonOk({ saved: true });
    ensureCsrfCookie(req, response);
    return applyCors(req, response);
  } catch (error) { return applyCors(req, jsonError(error)); }
}
