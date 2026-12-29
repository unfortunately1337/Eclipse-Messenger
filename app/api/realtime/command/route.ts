import { NextRequest } from "next/server";
import { z } from "zod";
import { redis } from "@/lib/server/redis";
import { jsonError, HttpError } from "@/lib/server/http";
import { readJsonBody } from "@/lib/server/request-body";
import { SESSION_COOKIE_NAME, CSRF_COOKIE_NAME } from "@/lib/server/constants";
import { POST as typing } from "../typing/route";
import { POST as recording } from "../recording/route";
import { POST as sending } from "../sending/route";
import { POST as presence } from "../presence/route";
import { POST as notificationState } from "../notification-state/route";
import { GET as signalRead, POST as signalSend } from "@/app/api/calls/[id]/signal/route";
import { GET as callsSnapshot } from "@/app/api/calls/route";

const capability = z.object({
  identity: z.object({ userId: z.string().min(1), sessionId: z.string().min(1) }),
  operation: z.enum(["typing", "recording", "sending", "presence", "notification-state", "call-signal-send", "call-signal-read", "calls-snapshot"]),
  input: z.unknown(),
});

export async function POST(req: NextRequest) {
  try {
    const { token } = z.object({ token: z.uuid() }).parse(await readJsonBody(req, 1024));
    const raw = await redis.take(`realtime:v1:command:${token}`);
    if (!raw) throw new HttpError(403, "Invalid command capability");
    const { identity, operation, input } = capability.parse(JSON.parse(raw));
    const session = await redis.get(`session:${identity.sessionId}`);
    if (!session || JSON.parse(session).userId !== identity.userId) throw new HttpError(401, "Session expired");
    // Reuse authoritative business guards; no cookies or target URLs come from
    // the socket. This endpoint cannot mint capabilities or select an account.
    const csrf = token;
    const isGet = operation === "call-signal-read" || operation === "calls-snapshot";
    const url = new URL("http://realtime.internal/api/command");
    const signalInput = operation.startsWith("call-signal-") ? z.object({ callId: z.uuid(), clientId: z.uuid().optional(), after: z.number().int().nonnegative().optional(), message: z.unknown().optional() }).parse(input) : null;
    if (signalInput?.clientId) url.searchParams.set("clientId", signalInput.clientId);
    if (signalInput?.after != null) url.searchParams.set("after", String(signalInput.after));
    const command = new NextRequest(url, { method: isGet ? "GET" : "POST", headers: {
      "Content-Type": "application/json", "X-CSRF-Token": csrf,
      cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(identity.sessionId)}; ${CSRF_COOKIE_NAME}=${csrf}`,
    }, ...(isGet ? {} : { body: JSON.stringify(signalInput ? signalInput.message : input) }) });
    if (operation === "calls-snapshot") return callsSnapshot(command);
    if (signalInput) return (operation === "call-signal-read" ? signalRead : signalSend)(command, { params: Promise.resolve({ id: signalInput.callId }) });
    const handlers = { typing, recording, sending, presence, "notification-state": notificationState };
    return handlers[operation as keyof typeof handlers](command);
  } catch (error) { return jsonError(error); }
}
