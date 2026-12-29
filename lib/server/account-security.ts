import { redis } from "@/lib/server/redis";
import { HttpError } from "./http";
import type { AccountSecurityLock } from "./session-security-state";

function accountLoginRestrictionKey(userId: string) {
  return `account:login-restricted:${userId}`;
}

export async function getAccountLoginRestriction(userId: string) {
  const key = accountLoginRestrictionKey(userId);
  const raw = await redis.get(key);
  if (!raw) return null;

  const ttlSeconds = await redis.ttl(key);
  let state: AccountSecurityLock;
  try { state = JSON.parse(raw) as AccountSecurityLock; } catch { throw new HttpError(503, "Состояние защиты аккаунта временно недоступно"); }
  return {
    restricted: true,
    ttlSeconds: Math.max(0, ttlSeconds),
    ownerSessionId: state.ownerSessionId ?? null,
    restrictedUntil: state.restrictedUntil ?? new Date(Date.now() + Math.max(0, ttlSeconds) * 1000).toISOString(),
  };
}

export async function assertAccountSecurityAccess(userId: string, sessionId: string | null) {
  const restriction = await getAccountLoginRestriction(userId);
  if (restriction?.restricted && (!sessionId || restriction.ownerSessionId !== sessionId)) {
    throw new HttpError(423, "Изменения аккаунта заблокированы на 24 часа после неподтверждённого входа. Используйте устройство, на котором выбрали «Это не я».", { restrictedUntil: restriction.restrictedUntil, ttlSeconds: restriction.ttlSeconds });
  }
  return restriction;
}
