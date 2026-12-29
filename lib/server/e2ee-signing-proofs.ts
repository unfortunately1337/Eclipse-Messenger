import { z } from "zod";
import { redis } from "./redis";
import { prisma } from "./prisma";
import { HttpError } from "./http";
import { enforceRateLimit } from "./rate-limit";
import { triggerRealtimeEvent, userPrivateChannel } from "./realtime";
import { requireSecretChatAccess } from "./secret-chat-access";

const bytes = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/);
export const signingChallengeSchema = z.object({
  id: z.string().uuid(), requesterId: z.string().min(1).max(128), subjectId: z.string().min(1).max(128), scopeId: z.string().min(1).max(256),
  rsaFingerprint: z.string().regex(/^[0-9a-f]{64}$/), signingFingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  iv: bytes.length(16), cipherText: bytes.min(24).max(4096), encryptedKey: bytes.min(344).max(1368), expiresAt: z.number().int().positive(),
}).strict();
type Challenge = z.infer<typeof signingChallengeSchema>;
type StoredProof = { cipher: Challenge; signature?: string };
const key = (id: string) => `e2ee:v3:proof:${id}`;
const inbox = (id: string) => `e2ee:v3:proof-inbox:${id}`;
async function scopeAccess(cipher: Challenge, userId: string, sessionId: string) {
  if (cipher.scopeId === "account") return;
  if (!cipher.scopeId.startsWith("secret:")) throw new HttpError(400, "Unknown signing proof scope");
  const chat = await prisma.secretChat.findUnique({ where: { id: cipher.scopeId.slice(7) }, include: { participants: true } });
  requireSecretChatAccess(chat, userId, sessionId);
  if (chat?.cryptoVersion !== 2 || !chat.participants.some(participant => participant.userId === cipher.subjectId) ||
      !chat.participants.some(participant => participant.userId === cipher.requesterId)) throw new HttpError(403, "Signing proof does not belong to this secret chat");
}
export async function submitSigningChallenge(userId: string, sessionId: string, raw: unknown) {
  const cipher = signingChallengeSchema.parse(raw), now = Date.now();
  if (cipher.requesterId !== userId || cipher.subjectId === userId) throw new HttpError(403, "Cannot create another account's proof challenge");
  if (cipher.expiresAt <= now || cipher.expiresAt > now + 125_000) throw new HttpError(400, "Expired signing proof challenge");
  await scopeAccess(cipher, userId, sessionId);
  if (!await prisma.user.findUnique({ where: { id: cipher.subjectId }, select: { id: true } })) throw new HttpError(404, "User not found");
  await enforceRateLimit({ key: `e2ee:proof:new:${userId}`, limit: 60, windowSeconds: 60 });
  await enforceRateLimit({ key: `e2ee:proof:pair:${userId}:${cipher.subjectId}`, limit: 8, windowSeconds: 60 });
  const encoded = JSON.stringify({ cipher } satisfies StoredProof);
  if (!await redis.setIfAbsent(key(cipher.id), encoded, 180)) {
    const existing = await redis.get(key(cipher.id));
    if (!existing || JSON.stringify((JSON.parse(existing) as StoredProof).cipher) !== JSON.stringify(cipher)) throw new HttpError(409, "Proof challenge ID already used");
  }
  await redis.sadd(inbox(cipher.subjectId), cipher.id); await redis.expire(inbox(cipher.subjectId), 240);
  await triggerRealtimeEvent({ channel: userPrivateChannel(cipher.subjectId), name: "identity:signing-proof", data: { pending: true } }).catch(() => {});
}
export async function listSigningChallenges(userId: string, sessionId: string) {
  const ids = await redis.smembers(inbox(userId)), result: Challenge[] = [];
  if (ids.length > 512) throw new HttpError(429, "Too many pending signing proofs");
  const rows = ids.length ? await redis.mget(...ids.map(key)) : [];
  for (let index = 0; index < ids.length; index++) {
    const row = rows[index] ? JSON.parse(rows[index]!) as StoredProof : null;
    if (!row || row.cipher.expiresAt <= Date.now() || row.signature) { await redis.srem(inbox(userId), ids[index]); continue; }
    if (row.cipher.subjectId !== userId) continue;
    try { await scopeAccess(row.cipher, userId, sessionId); } catch { continue; }
    result.push(row.cipher);
    if (result.length >= 16) break;
  }
  return result;
}
export async function answerSigningChallenge(userId: string, sessionId: string, id: string, signature: string) {
  z.string().uuid().parse(id);
  if (!/^[A-Za-z0-9+/]{86}==$/.test(signature) || Buffer.from(signature, "base64").length !== 64) throw new HttpError(400, "Invalid proof signature");
  const encoded = await redis.get(key(id));
  if (!encoded) throw new HttpError(404, "Proof challenge expired");
  const row = JSON.parse(encoded) as StoredProof;
  if (row.cipher.subjectId !== userId) throw new HttpError(403, "Cannot answer another user's signing challenge");
  if (row.cipher.expiresAt <= Date.now()) throw new HttpError(410, "Proof challenge expired");
  await scopeAccess(row.cipher, userId, sessionId);
  if (row.signature && row.signature !== signature) throw new HttpError(409, "Signing proof already answered");
  if (!row.signature && !await redis.compareAndSet(key(id), encoded, JSON.stringify({ ...row, signature }), 180)) throw new HttpError(409, "Signing proof changed concurrently");
  await redis.srem(inbox(userId), id);
  await triggerRealtimeEvent({ channel: userPrivateChannel(row.cipher.requesterId), name: "identity:signing-proof", data: { ready: true } }).catch(() => {});
}
export async function readSigningProofs(userId: string, ids: string[]) {
  z.array(z.string().uuid()).max(32).parse(ids);
  const rows = ids.length ? await redis.mget(...ids.map(key)) : [];
  return rows.flatMap(raw => {
    if (!raw) return [];
    const row = JSON.parse(raw) as StoredProof;
    return row.cipher.requesterId === userId && row.cipher.expiresAt > Date.now() && row.signature ? [{ id: row.cipher.id, signature: row.signature }] : [];
  });
}
