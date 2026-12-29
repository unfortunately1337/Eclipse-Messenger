import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUserFromRequest } from "@/lib/server/auth";
import { verifyCsrf } from "@/lib/server/csrf";
import { applyCors, handleOptions, HttpError, jsonError, jsonOk } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { readJsonBody } from "@/lib/server/request-body";
import { claimWelcomeGift } from "@/lib/server/welcome-gift";

const emptySchema = z.strictObject({});

export async function POST(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user } = await requireUserFromRequest(req);
    const contentLength = req.headers.get("content-length");
    if (contentLength && contentLength !== "0") {
      const body = await readJsonBody(req, 128);
      if (body !== null && body !== undefined) emptySchema.parse(body);
    } else if (req.body) {
      const raw = (await req.text()).trim();
      if (raw.length > 0) {
        if (raw.length > 128) throw new HttpError(413, "Слишком большой запрос");
        let parsed: unknown;
        try {
          parsed = JSON.parse(raw);
        } catch {
          throw new HttpError(400, "Некорректный JSON");
        }
        emptySchema.parse(parsed);
      }
    }
    await enforceRateLimit({ key: `welcome-gift:${user.id}`, limit: 10, windowSeconds: 60 });
    const { result, publish } = await claimWelcomeGift(user.id);
    const delivery = publish();
    after(() => delivery);
    return applyCors(req, jsonOk(result));
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}

export function OPTIONS(req: NextRequest) {
  return handleOptions(req);
}
