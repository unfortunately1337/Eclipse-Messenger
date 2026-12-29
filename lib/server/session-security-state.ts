export type LoginDecision = "allow" | "terminate" | "reject";
export type AccountSecurityLock = { ownerSessionId?: string; restrictedAt: string; restrictedUntil?: string };
export type SecuritySessionData = { userId: string; createdAt: string; lastSeenAt?: string; userAgent?: string | null; ip?: string | null; securityRestrictedUntil?: string | null; loginReviewRequired?: boolean; securityOrder?: number };
export type SecuritySessionCommand =
  | { op: "touch"; userId: string; sessionId: string; seenAt: string; ttl: number }
  | { op: "register"; userId: string; sessionId: string; now: number; ttl: number; userAgent: string | null; ip: string | null; createdAt: string; restrictedUntil: string }
  | { op: "review"; userId: string; actorId: string; sessionId: string; publicId: string; decision: LoginDecision; now: number; ttl: number; restrictedAt: string; restrictedUntil: string };
export type SecuritySessionResult = { code: "ok" | "locked" | "forbidden" | "self" | "older" | "missing" | "not-reviewable"; data?: SecuritySessionData; existingCount?: number; decision?: LoginDecision; changed?: boolean; lock?: AccountSecurityLock | null; targetSessionId?: string };
export const loginReviewKey = (userId: string, sessionId: string) => `account:login-review:${userId}:${sessionId}`;
export const accountLockKey = (userId: string) => `account:login-restricted:${userId}`;

/** A single Redis operation arbitrates session registration, review and incident
 * ownership. A login racing a rejection cannot appear after the freeze check. */
export const SECURITY_SESSION_SCRIPT = `
local c = cjson.decode(ARGV[1])
local prefix = 'session:'
local index = 'user:sessions:' .. c.userId
local lockKey = 'account:login-restricted:' .. c.userId
local function decode(raw)
 if not raw then return nil end
 local ok, value = pcall(cjson.decode, raw)
 if ok and type(value) == 'table' then return value end
 return nil
end
local function result(v) return cjson.encode(v) end
if c.op == 'touch' then
 local data=decode(redis.call('GET',prefix .. c.sessionId))
 if not data or data.userId~=c.userId then return result({code='missing'}) end
 data.lastSeenAt=c.seenAt
 redis.call('SET',prefix .. c.sessionId,cjson.encode(data),'EX',c.ttl)
 return result({code='ok',data=data})
end
local rawLock = redis.call('GET', lockKey)
local lock = decode(rawLock)
if c.op == 'register' then
 if rawLock then return result({code='locked',lock=lock}) end
 local count = 0
 for _, sid in ipairs(redis.call('SMEMBERS', index)) do
  local data = decode(redis.call('GET', prefix .. sid))
  if data and data.userId == c.userId then count=count+1 else redis.call('SREM',index,sid) end
 end
 local seq = redis.call('INCR', 'account:session-order:' .. c.userId)
 local data = {userId=c.userId, createdAt=c.createdAt,lastSeenAt=c.createdAt,userAgent=c.userAgent,ip=c.ip,securityOrder=seq,loginReviewRequired=count>0,securityRestrictedUntil=cjson.null}
 if count>0 then data.securityRestrictedUntil=c.restrictedUntil end
 redis.call('SET',prefix .. c.sessionId,cjson.encode(data),'EX',c.ttl)
 redis.call('SADD',index,c.sessionId)
 return result({code='ok',data=data,existingCount=count})
end
local actor=decode(redis.call('GET',prefix .. c.actorId))
if not actor or actor.userId~=c.userId then return result({code='forbidden'}) end
if c.actorId==c.sessionId then return result({code='self'}) end
if rawLock and (not lock or lock.ownerSessionId~=c.actorId) then return result({code='locked',lock=lock}) end
if actor.securityRestrictedUntil and actor.securityRestrictedUntil~=cjson.null and actor.securityRestrictedUntil>c.restrictedAt and (not lock or lock.ownerSessionId~=c.actorId) then return result({code='forbidden'}) end
local reviewKey='account:login-review:' .. c.userId .. ':' .. c.publicId
local previous=decode(redis.call('GET',reviewKey))
if previous and previous.decision~='allow' then return result({code='ok',decision=previous.decision,changed=false,lock=lock,targetSessionId=previous.sessionId}) end
local target=decode(redis.call('GET',prefix .. c.sessionId))
if not target then return result({code='missing'}) end
if target.userId~=c.userId then return result({code='forbidden'}) end
local newer=false
if type(actor.securityOrder)=='number' and type(target.securityOrder)=='number' then newer=target.securityOrder>actor.securityOrder
elseif type(actor.createdAt)=='string' and type(target.createdAt)=='string' then newer=target.createdAt>actor.createdAt end
if not newer then return result({code='older'}) end
if previous and previous.decision=='allow' and c.decision=='allow' then return result({code='ok',decision='allow',changed=false,lock=lock}) end
if c.decision~='terminate' and target.loginReviewRequired~=true then return result({code='not-reviewable'}) end
if c.decision=='reject' and not rawLock then
 lock={ownerSessionId=c.actorId,restrictedAt=c.restrictedAt,restrictedUntil=c.restrictedUntil}
 redis.call('SET',lockKey,cjson.encode(lock),'EX',86400)
end
redis.call('SET',reviewKey,cjson.encode({decision=c.decision,actorSessionId=c.actorId,sessionId=c.sessionId,reviewedAt=c.restrictedAt}),'EX',c.ttl)
if c.decision=='allow' then
 target.securityRestrictedUntil=cjson.null
 target.loginReviewRequired=false
 redis.call('SET',prefix .. c.sessionId,cjson.encode(target),'EX',c.ttl)
end
if c.decision~='allow' then redis.call('DEL',prefix .. c.sessionId);redis.call('SREM',index,c.sessionId) end
return result({code='ok',decision=c.decision,changed=true,lock=lock,targetSessionId=c.sessionId})
`;

/** Synchronous reducer for the development in-memory adapter; no awaits between
 * validation and mutation. Production uses the matching atomic Lua operation. */
export function memorySecuritySession(store: Map<string, string>, expirations: Map<string, number>, c: SecuritySessionCommand): SecuritySessionResult {
  const get = (key: string) => { if ((expirations.get(key) ?? Infinity) <= Date.now()) { store.delete(key); expirations.delete(key); } return store.get(key); };
  const read = <T,>(key: string): T | null => { try { const raw = get(key); return raw ? JSON.parse(raw) as T : null; } catch { return null; } };
  const put = (key: string, value: unknown, ttl = c.ttl) => { store.set(key, JSON.stringify(value)); expirations.set(key, Date.now() + ttl * 1000); };
  const index = `user:sessions:${c.userId}`, lockKey = accountLockKey(c.userId), rawLock = get(lockKey), lock = read<AccountSecurityLock>(lockKey);
  const sessions = new Set(read<string[]>(index) ?? []);
  if (c.op === "touch") {
    const data = read<SecuritySessionData>(`session:${c.sessionId}`);
    if (!data || data.userId !== c.userId) return { code: "missing" };
    data.lastSeenAt = c.seenAt; put(`session:${c.sessionId}`, data);
    return { code: "ok", data };
  }
  if (c.op === "register") {
    if (rawLock) return { code: "locked", lock };
    for (const sid of sessions) if (read<SecuritySessionData>(`session:${sid}`)?.userId !== c.userId) sessions.delete(sid);
    const count = sessions.size, sequenceKey = `account:session-order:${c.userId}`, seq = Number(get(sequenceKey) ?? 0) + 1;
    store.set(sequenceKey, String(seq));
    const data: SecuritySessionData = { userId: c.userId, createdAt: c.createdAt, lastSeenAt: c.createdAt, userAgent: c.userAgent, ip: c.ip, securityOrder: seq, loginReviewRequired: count > 0, securityRestrictedUntil: count ? c.restrictedUntil : null };
    put(`session:${c.sessionId}`, data); sessions.add(c.sessionId); store.set(index, JSON.stringify([...sessions]));
    return { code: "ok", data, existingCount: count };
  }
  const actor = read<SecuritySessionData>(`session:${c.actorId}`);
  if (!actor || actor.userId !== c.userId) return { code: "forbidden" };
  if (c.actorId === c.sessionId) return { code: "self" };
  if (rawLock && lock?.ownerSessionId !== c.actorId) return { code: "locked", lock };
  if (actor.securityRestrictedUntil && actor.securityRestrictedUntil > c.restrictedAt && lock?.ownerSessionId !== c.actorId) return { code: "forbidden" };
  const reviewKey = loginReviewKey(c.userId, c.publicId), previous = read<{ decision: LoginDecision; sessionId?: string }>(reviewKey);
  if (previous && previous.decision !== "allow") return { code: "ok", decision: previous.decision, changed: false, lock, targetSessionId: previous.sessionId };
  const target = read<SecuritySessionData>(`session:${c.sessionId}`);
  if (!target) return { code: "missing" };
  if (target.userId !== c.userId) return { code: "forbidden" };
  const newer = actor.securityOrder !== undefined && target.securityOrder !== undefined ? target.securityOrder > actor.securityOrder : target.createdAt > actor.createdAt;
  if (!newer) return { code: "older" };
  if (previous?.decision === "allow" && c.decision === "allow") return { code: "ok", decision: "allow", changed: false, lock };
  if (c.decision !== "terminate" && !target.loginReviewRequired) return { code: "not-reviewable" };
  const nextLock = c.decision === "reject" && !rawLock ? { ownerSessionId: c.actorId, restrictedAt: c.restrictedAt, restrictedUntil: c.restrictedUntil } : lock;
  if (nextLock && !rawLock) put(lockKey, nextLock, 86400);
  put(reviewKey, { decision: c.decision, actorSessionId: c.actorId, sessionId: c.sessionId, reviewedAt: c.restrictedAt });
  if (c.decision === "allow") { target.securityRestrictedUntil = null; target.loginReviewRequired = false; put(`session:${c.sessionId}`, target); }
  if (c.decision !== "allow") { store.delete(`session:${c.sessionId}`); expirations.delete(`session:${c.sessionId}`); sessions.delete(c.sessionId); store.set(index, JSON.stringify([...sessions])); }
  return { code: "ok", decision: c.decision, changed: true, lock: nextLock, targetSessionId: c.sessionId };
}
