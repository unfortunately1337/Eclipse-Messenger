import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { redis } from "./redis";
import { HttpError } from "./http";
import { listSessionsForUser } from "./session";
import { accountSecurityLockName } from "./account-security-write";
import { getAccountLoginRestriction } from "./account-security";
import { loginReviewKey, type LoginDecision, type SecuritySessionData } from "./session-security-state";
import { triggerRealtimeEvent, userPrivateChannel } from "./realtime";
import { sendEclipseSystemMessage } from "./eclipse-bot";
import { invalidateChatListPayloadCache } from "./chat-list";
import { ECLIPSE_DIALOG_LINK, type EclipseSystemPayload } from "@/lib/eclipse-system";
import { SESSION_TTL_SECONDS } from "./constants";
import { isPublicSessionId, publicSessionId, publicSystemPayload } from "./session-identifiers";
import { getSessionSecurityRestriction } from "./session";

export function isNewerLogin(actor: SecuritySessionData, target: SecuritySessionData) {
  return actor.securityOrder !== undefined && target.securityOrder !== undefined ? target.securityOrder > actor.securityOrder : target.createdAt > actor.createdAt;
}
export async function pendingLoginReviews(userId: string, currentSessionId: string, current: SecuritySessionData) {
  const lock = await getAccountLoginRestriction(userId);
  if ((lock && lock.ownerSessionId !== currentSessionId) || (getSessionSecurityRestriction(current) && lock?.ownerSessionId !== currentSessionId)) return [];
  const sessions = (await listSessionsForUser(userId)).filter(item => item.sessionId !== currentSessionId && item.data.loginReviewRequired && isNewerLogin(current, item.data));
  const states = sessions.length ? await redis.mget(...sessions.map(item => loginReviewKey(userId, publicSessionId(item.sessionId)))) : [];
  return sessions.filter((_, index) => !states[index]).sort((a, b) => b.data.createdAt.localeCompare(a.data.createdAt)).slice(0, 20).map(item => ({ sessionId: publicSessionId(item.sessionId), createdAt: item.data.createdAt, userAgent: item.data.userAgent ?? null, ip: item.data.ip ?? null }));
}
export async function reviewLoginSession(userId: string, actorId: string, targetId: string, decision: LoginDecision) {
  if (!isPublicSessionId(targetId)) throw new HttpError(400, "Некорректный идентификатор устройства");
  const target = (await listSessionsForUser(userId)).find(item => publicSessionId(item.sessionId) === targetId);
  // Serializes the incident decision with password/TOTP writes, while the Redis
  // operation also serializes it with all session-creation paths.
  const result = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${accountSecurityLockName(userId)}))`;
    return redis.securitySession({ op: "review", userId, actorId, sessionId: target?.sessionId ?? "", publicId: targetId, decision, now: Date.now(), ttl: SESSION_TTL_SECONDS,
      restrictedAt: new Date().toISOString(), restrictedUntil: new Date(Date.now() + 86400_000).toISOString() });
  });
  if (result.code === "locked") throw new HttpError(423, "Используйте устройство, на котором выбрали «Это не я»");
  if (result.code === "missing") throw new HttpError(410, "Эта сессия уже завершена");
  if (result.code !== "ok" || !result.decision) throw new HttpError(403, "Подтверждать или завершать новый вход можно только из более ранней сессии этого аккаунта");
  if (result.decision !== "allow") {
    await triggerRealtimeEvent({ channel: userPrivateChannel(userId), name: "session:destroyed", data: { sessionId: targetId, userId, reason: "security", destroyedAt: new Date().toISOString() } }).catch(() => {});
    const rejected = result.decision === "reject";
    const body = ["Доступ с этого устройства прекращён. Ваши чаты и данные сохранены.", "",
      ...(rejected ? ["На 24 часа новые входы и изменения настроек безопасности заблокированы на остальных устройствах. Управлять защитой может только устройство, на котором вы выбрали «Это не я».", ""] : []),
      "Если вход был не вашим, смените пароль и включите двухфакторную защиту.",
      "Сменить пароль: Настройки → Приватность и безопасность → Безопасность → Пароль.",
      "Включить 2FA: Настройки → Приватность и безопасность → Безопасность → Двухфакторная защита.",
    ].join("\n");
    const key = createHash("sha256").update(JSON.stringify([userId, targetId])).digest("hex");
    await sendEclipseSystemMessage({ userId, messageId: `security-session-ended-${key}`, payload: { title: "Сессия завершена", body, eventType: "session_terminated" } });
  }
  const legacyId = target?.sessionId ?? result.targetSessionId;
  const messages = await prisma.message.findMany({ where: { isSystemMessage: true, conversation: { type: "eclipse", ownerUserId: userId, isSystem: true }, AND: [{ systemPayload: { path: ["eventType"], equals: "new_login" } }, { OR: [targetId, ...(legacyId ? [legacyId] : [])].map(id => ({ systemPayload: { path: ["metadata", "sessionId"], equals: id } })) }] }, select: { id: true, senderId: true, systemPayload: true, createdAt: true } });
  for (const message of messages) {
    const payload = publicSystemPayload(message.systemPayload as EclipseSystemPayload);
    if (result.decision === "allow" && ["reject", "terminate"].includes(payload.metadata?.loginReview ?? "")) continue;
    const next: EclipseSystemPayload = { ...payload, actions: result.decision === "allow" ? payload.actions?.filter(action => ["terminate_session", "terminate_sessions", "terminate_other_sessions"].includes(action.action)).slice(0, 1) : [], metadata: { ...payload.metadata, loginReview: result.decision } };
    // An acknowledgement finishing late must not restore the button after a
    // different trusted tab has already terminated this login.
    const updated = await prisma.message.updateMany({ where: { id: message.id, ...(result.decision === "allow" ? { systemPayload: { equals: message.systemPayload as Prisma.InputJsonValue } } : {}) }, data: { systemPayload: next } });
    if (!updated.count) continue;
    await triggerRealtimeEvent({ channel: userPrivateChannel(userId), name: "message:edited", data: { chatType: "eclipse", fromLink: ECLIPSE_DIALOG_LINK, id: message.id, senderId: message.senderId, systemPayload: next, createdAt: message.createdAt.toISOString() } }).catch(() => {});
  }
  invalidateChatListPayloadCache(userId);
  await triggerRealtimeEvent({ channel: userPrivateChannel(userId), name: "security:login-reviewed", data: { sessionId: targetId, decision: result.decision, restrictedUntil: result.lock?.restrictedUntil ?? null } }).catch(() => {});
  const activeLock = await getAccountLoginRestriction(userId);
  return { sessionId: targetId, decision: result.decision, restrictedUntil: activeLock?.restrictedUntil ?? null, restrictedForSeconds: activeLock?.ttlSeconds ?? 0 };
}
