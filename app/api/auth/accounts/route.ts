import { otherSessions } from "@/lib/server/connected-accounts";
import { NextRequest } from "next/server";
import { ensureCsrfCookie } from "@/lib/server/csrf";
import { applyCors, handleOptions, jsonError, jsonOk } from "@/lib/server/http";
import { prisma } from "@/lib/server/prisma";
import { getAccountUnreadCounts } from "@/lib/server/account-unread";
import {
  clearSecondarySessionCookie,
  getSessionFromRequest,
} from "@/lib/server/session";

export async function GET(req: NextRequest) {
  try {
    const primarySession = await getSessionFromRequest(req);
    if (!primarySession) {
      return applyCors(req, jsonOk({ accounts: [], canAddAccount: true }));
    }

    const extras = await otherSessions(req);
    const sessions = [primarySession, ...extras];
    const users = await Promise.all(sessions.map(session => prisma.user.findUnique({
      where: { id: session.data.userId },
      select: { id: true, displayName: true, link: true, avatarUrl: true },
    })));
    if (!users[0]) return applyCors(req, jsonOk({ accounts: [], canAddAccount: true }));
    const valid = sessions.filter((session, index) => users[index] &&
      sessions.findIndex(s => s.data.userId === session.data.userId) === index);
    const unreadCounts = await getAccountUnreadCounts(valid.map(s => ({
      userId: s.data.userId, sessionId: s.sessionId,
    })));
    const accounts = valid.map(session => {
      const user = users[sessions.indexOf(session)]!;
      return { ...user, isActive: session === primarySession, unreadCount: unreadCounts.get(user.id) ?? 0 };
    });
    const res = jsonOk({ accounts, canAddAccount: accounts.length < 3 });
    ensureCsrfCookie(req, res);
    res.headers.set("Cache-Control", "private, no-store");
    for (const extra of extras) {
      if (!valid.includes(extra)) clearSecondarySessionCookie(res, extra.slot);
    }

    return applyCors(req, res);
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}

export function OPTIONS(req: NextRequest) {
  return handleOptions(req);
}
