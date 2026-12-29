import type { NextRequest } from "next/server";
import { requireUserFromRequest } from "@/lib/server/auth";
import { verifyCsrf } from "@/lib/server/csrf";
import { applyCors, handleOptions, HttpError, jsonError, jsonOk } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { readRequestBody } from "@/lib/server/request-body";
import { speechProviders, transcribe } from "@/lib/server/transcription";

export async function GET(req: NextRequest) {
  try {
    await requireUserFromRequest(req);
    return applyCors(req, jsonOk({ providers: speechProviders() }));
  } catch (error) { return applyCors(req, jsonError(error)); }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user } = await requireUserFromRequest(req);
    if (!user.verified) throw new HttpError(403, "Подтвердите аккаунт");
    const provider = req.nextUrl.searchParams.get("provider") ?? "";
    if (!speechProviders().includes(provider)) throw new HttpError(503, "Расшифровка недоступна");
    if (req.headers.get("content-type") !== "application/octet-stream") throw new HttpError(415, "Некорректная запись");
    await enforceRateLimit({ key: "asr:user:" + user.id, limit: 12, windowSeconds: 60 });
    const pcm = await readRequestBody(req, 32000 * 300);
    await enforceRateLimit({ key: "asr:total:" + provider, limit: 60, windowSeconds: 60 });
    const result = await transcribe(provider, pcm, req.signal, req.nextUrl.searchParams.get("lang"));
    return applyCors(req, jsonOk(result));
  } catch (error) { return applyCors(req, jsonError(error)); }
}

export function OPTIONS(req: NextRequest) { return handleOptions(req); }
