import { otherSessions } from "@/lib/server/connected-accounts";
import { readJsonBody } from "@/lib/server/request-body";
import { NextRequest } from "next/server";
import { z } from "zod";
import { requireUserFromRequest } from "@/lib/server/auth";
import { ensureCsrfCookie, verifyCsrf } from "@/lib/server/csrf";
import { HttpError, applyCors, handleOptions, jsonError, jsonOk } from "@/lib/server/http";
import { publicSessionId } from "@/lib/server/session-identifiers";
import { normalizeRecordedSessionIp } from "@/lib/server/session-metadata";
import { withAccountSecurityWrite } from "@/lib/server/account-security-write";
import {
  clearSecondarySessionCookie,
  clearSessionCookie,
  destroySessionById,
  getSessionSecurityRestriction,
  listSessionsForUser,
  promoteSecondarySession,
} from "@/lib/server/session";

const deleteSchema = z.object({
  sessionId: z.string().min(1),
});

export async function GET(req: NextRequest) {
  try {
    const { user, sessionId, sessionData } = await requireUserFromRequest(req);
    const sessions = await listSessionsForUser(user.id);
    const currentRestriction = getSessionSecurityRestriction(sessionData);
    const res = jsonOk({
      currentSessionId: publicSessionId(sessionId),
      currentSessionSecurityRestriction: currentRestriction,
      sessions: sessions.map((item) => ({
        id: publicSessionId(item.sessionId),
        createdAt: item.data.createdAt,
        lastSeenAt: item.data.lastSeenAt ?? null,
        userAgent: item.data.userAgent ?? null,
        ip: normalizeRecordedSessionIp(item.data.ip),
        securityRestrictedUntil: item.data.securityRestrictedUntil ?? null,
      })),
    });
    res.headers.set("Cache-Control", "no-store");
    ensureCsrfCookie(req, res);
    return applyCors(req, res);
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}

export async function DELETE(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user, sessionId } = await requireUserFromRequest(req);
    const body = deleteSchema.parse(await readJsonBody(req, 128 * 1024));

    const extras = (await otherSessions(req)).filter(s => s.data.userId !== user.id);
    const secondarySession = extras.find(s => publicSessionId(s.sessionId) === body.sessionId) ?? extras[0];
    const owned = (await listSessionsForUser(user.id)).find(item => publicSessionId(item.sessionId) === body.sessionId);
    const isSecondaryOwner = secondarySession ? body.sessionId === publicSessionId(secondarySession.sessionId) : false;

    if (!owned && !isSecondaryOwner) {
      throw new HttpError(403, "У вас нет прав для завершения этой сессии");
    }

    const targetId = owned?.sessionId ?? secondarySession!.sessionId;
    const isCurrentRemoved = targetId === sessionId;
    const isSecondaryRemoved = secondarySession ? targetId === secondarySession.sessionId : false;
    await withAccountSecurityWrite(user.id, sessionId, async () => { await destroySessionById(targetId); }, !isCurrentRemoved && !isSecondaryOwner);

    const res = jsonOk({
      removedSessionId: body.sessionId,
      currentSessionId: isCurrentRemoved ? (secondarySession ? publicSessionId(secondarySession.sessionId) : null) : publicSessionId(sessionId),
      isCurrentRemoved,
      switchedToRemaining: Boolean(isCurrentRemoved && secondarySession),
    });

    if (isCurrentRemoved) {
      if (secondarySession && secondarySession.sessionId !== sessionId) {
        promoteSecondarySession(res, secondarySession.sessionId, secondarySession.data.userId, secondarySession.slot);
      } else {
        clearSessionCookie(res);
      }
    }
    if (isSecondaryRemoved && secondarySession) {
      clearSecondarySessionCookie(res, secondarySession.slot);
    }
    ensureCsrfCookie(req, res);
    return applyCors(req, res);
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}

export function OPTIONS(req: NextRequest) {
  return handleOptions(req);
}
