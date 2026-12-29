import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { redis } from "@/lib/server/redis";
import { verifyCsrf } from "@/lib/server/csrf";
import { requireQrOwner } from "@/lib/server/qr-login-owner";
import { jsonError, jsonOk, HttpError } from "@/lib/server/http";
import { readJsonBody } from "@/lib/server/request-body";
import { enforceRateLimit } from "@/lib/server/rate-limit";

export async function POST(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { qrToken } = z.object({ qrToken: z.uuid() }).parse(await readJsonBody(req,1024));
    const raw = await redis.get(`qr-login-token:${qrToken}`);
    if (!raw) throw new HttpError(410,"QR code expired");
    const data = JSON.parse(raw);
    requireQrOwner(req,data.ownerHash);
    await enforceRateLimit({key:`qr:realtime:${qrToken}`,limit:60,windowSeconds:60});
    const ticket = randomBytes(32).toString("base64url");
    await redis.set(`realtime:v1:ticket:${ticket}`,JSON.stringify({kind:"qr",qrToken,ownerHash:data.ownerHash}),"EX",30);
    return jsonOk({ticket,url:"/realtime/ws"});
  } catch(error) { return jsonError(error); }
}
