import { NextRequest } from "next/server";
import { z } from "zod";
import { requireUserFromRequest } from "@/lib/server/auth";
import { ensureCsrfCookie, verifyCsrf } from "@/lib/server/csrf";
import { applyCors, handleOptions, jsonError, jsonOk } from "@/lib/server/http";
import { readJsonBody } from "@/lib/server/request-body";
import { answerSigningChallenge, listSigningChallenges, readSigningProofs, submitSigningChallenge } from "@/lib/server/e2ee-signing-proofs";

export function OPTIONS(req: NextRequest) { return handleOptions(req); }
export async function GET(req: NextRequest) {
  try {
    const { user, sessionId } = await requireUserFromRequest(req);
    const ids = req.nextUrl.searchParams.getAll("id");
    const res = jsonOk({ challenges: await listSigningChallenges(user.id, sessionId), proofs: await readSigningProofs(user.id, ids) });
    ensureCsrfCookie(req, res); return applyCors(req, res);
  } catch (error) { return applyCors(req, jsonError(error)); }
}
export async function POST(req: NextRequest) {
  try {
    verifyCsrf(req); const { user, sessionId } = await requireUserFromRequest(req);
    const body = z.discriminatedUnion("operation", [
      z.object({ operation: z.literal("challenge"), cipher: z.unknown() }).strict(),
      z.object({ operation: z.literal("answer"), id: z.string().uuid(), signature: z.string().max(128) }).strict(),
    ]).parse(await readJsonBody(req, 16 * 1024));
    if (body.operation === "challenge") await submitSigningChallenge(user.id, sessionId, body.cipher);
    else await answerSigningChallenge(user.id, sessionId, body.id, body.signature);
    const res = jsonOk({ saved: true }); ensureCsrfCookie(req, res); return applyCors(req, res);
  } catch (error) { return applyCors(req, jsonError(error)); }
}
