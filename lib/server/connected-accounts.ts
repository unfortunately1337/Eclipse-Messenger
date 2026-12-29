import type { NextRequest } from "next/server";
import { HttpError } from "./http";
import { getSecondarySessionFromRequest } from "./session";

export async function otherSessions(req: NextRequest) {
  const sessions = await Promise.all(([2, 3] as const).map(async slot => {
    const session = await getSecondarySessionFromRequest(req, slot);
    return session ? { ...session, slot } : null;
  }));
  return sessions.filter(session => session !== null);
}

export async function accountSlot(req: NextRequest, currentId?: string, nextId?: string) {
  const sessions = await otherSessions(req);
  if (nextId && (currentId === nextId || sessions.some(s => s.data.userId === nextId))) {
    throw new HttpError(400, "Этот аккаунт уже добавлен");
  }
  const occupied = sessions.filter(s => s.data.userId !== currentId);
  if (currentId && new Set(occupied.map(s => s.data.userId)).size >= 2) {
    throw new HttpError(409, "Можно добавить не больше трёх аккаунтов");
  }
  return occupied.some(s => s.slot === 2) ? 3 : 2;
}
