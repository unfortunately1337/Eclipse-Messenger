import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { assertAccountSecurityAccess } from "./account-security";
import { redis } from "./redis";
import { HttpError } from "./http";
import { assertSessionCanUseSensitiveSettings } from "./session";
import type { SecuritySessionData } from "./session-security-state";

export const accountSecurityLockName = (userId: string) => `account-security:${userId}`;
export async function assertAccountSecurityWrite(userId: string, sessionId: string | null, sensitive = false) {
  const lock = await assertAccountSecurityAccess(userId, sessionId);
  if (sessionId) {
    const raw = await redis.get(`session:${sessionId}`);
    const data = raw ? JSON.parse(raw) as SecuritySessionData : null;
    if (!data || data.userId !== userId) throw new HttpError(401, "Сессия завершена");
    if (sensitive && lock?.ownerSessionId !== sessionId) assertSessionCanUseSensitiveSettings(data);
  }
}
export async function withAccountSecurityWrite<T>(userId: string, sessionId: string | null, work: (tx: Prisma.TransactionClient) => Promise<T>, sensitive = false) {
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${accountSecurityLockName(userId)}))`;
    await assertAccountSecurityWrite(userId, sessionId, sensitive);
    return work(tx);
  });
}
