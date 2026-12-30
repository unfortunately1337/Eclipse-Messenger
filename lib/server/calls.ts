import { createHash, randomUUID } from "node:crypto";
import type { CallKind, CallMode, CallStatus, CallView, CallTransport, GroupCallActivity } from "@/lib/calls";
import { redis } from "./redis";
import { prisma } from "./prisma";
import { HttpError } from "./http";
import { normalizeLink } from "./validation";
import { canUserCall, getPrivacySettings } from "./privacy-settings";
import { callIdentity, createCallRoom, deleteCallRoom, issueCallConnection, removeCallParticipant, livekitConfigured } from "./livekit";
import { triggerRealtimeChannels, userPrivateChannel } from "./realtime";
import { createCallHistory, updateCallHistory } from "./call-history";
import { deliverCallOnce } from "./call-delivery";
import { deliverCallNotification } from "./call-notifications";
import { assertCallCooldown, recordCallOutcome } from "./call-abuse";
import type { CallOutcome } from "@/lib/call-history";
import { readParticipantAudio, writeParticipantAudio, type ParticipantAudio } from "./call-audio";
import { p2pCallsConfigured } from "./call-ice";
import { p2pConnection, releaseP2PCall } from "./call-p2p";

const TTL = 8 * 60 * 60;
const RING_MS = 45_000;
const LEASE_MS = 90_000;
const recordKey = (id: string) => `calls:v1:record:${id}`;
const userKey = (id: string) => `calls:v1:user:${id}`;
const threadKey = (kind: CallKind, id: string) => `calls:v1:thread:${kind}:${id}`;
type Party = { sessionId: string; lastSeen: number };
export type CallRecord = {
  transport?: CallTransport;
  id: string; kind: CallKind; mode: CallMode; status: CallStatus; chatId: string;
  link: string; callerId: string; invitedIds: string[]; parties: Record<string, Party>;
  createdAt: number; startedAt: number | null; expiresAt: number; revision: number;
  endedAt?: number; endReason?: CallOutcome;
};
type Actor = { userId: string; sessionId: string };

async function read(id: string): Promise<CallRecord | null> {
  const raw = await redis.get(recordKey(id));
  return raw ? JSON.parse(raw) as CallRecord : null;
}

export async function notifyCall(call: CallRecord) {
  const ids = new Set([...call.invitedIds, ...Object.keys(call.parties)]);
  if (call.kind === "group") {
    const members = await prisma.groupMember.findMany({ where: { groupId: call.chatId }, select: { userId: true } });
    members.forEach(member => ids.add(member.userId));
  }
  const results = await Promise.allSettled([deliverCallRealtime(call, [...ids]), deliverCallNotification(call)]);
  const failures = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
  if (failures.length) throw new AggregateError(failures.map(result => result.reason), "Call delivery deferred");
  return results.every(result => result.status === "fulfilled" && result.value);
}

async function release(call: CallRecord, extraIds: string[] = []) {
  // Polling and hangup can reconcile the same ended room concurrently. One
  // cleanup owns the history delivery lease; the others must not report failure.
  const lock = `calls:cleanup:group:${call.id}:lock`, token = randomUUID();
  if (call.kind === "group" && !await redis.setIfAbsent(lock, token, 30)) return;
  try {
    await recordCallOutcome(call);
    if (call.kind === "group") await updateCallHistory(call);
    else await updateCallHistory(call).catch(() => { console.warn("Call history update failed"); });
    const ids = [...new Set([...call.invitedIds, ...Object.keys(call.parties), ...extraIds])];
    await Promise.all([
      redis.compareAndDelete(threadKey(call.kind, call.chatId), call.id),
      ...ids.map(id => redis.compareAndDelete(userKey(id), call.id)),
    ]);
    if (call.transport === "p2p") await releaseP2PCall(call);
    else {
      await Promise.all(ids.map(userId => removeCallParticipant(call.id, userId)));
      await deleteCallRoom(call.id);
    }
    await redis.set(`calls:cleanup:v1:${call.id}`, "1", "EX", 3600);
  } finally {
    if (call.kind === "group") await redis.compareAndDelete(lock, token);
  }
}

async function mutate(id: string, update: (call: CallRecord) => void) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const raw = await redis.get(recordKey(id));
    if (!raw) throw new HttpError(410, "Звонок завершён");
    const call = JSON.parse(raw) as CallRecord;
    update(call);
    call.revision++;
    const seconds = call.status === "ended" ? 3600 : Math.max(1, Math.ceil((call.expiresAt - Date.now()) / 1000) + 120);
    if (await redis.compareAndSet(recordKey(id), raw, JSON.stringify(call), seconds)) return call;
  }
  throw new HttpError(409, "Состояние звонка изменилось. Повторите действие.");
}

// A lost tab must not leave the callee permanently busy. Every read reconciles
// leases; CAS prevents a delayed heartbeat from resurrecting an ended call.
export async function reconcileCall(id: string) {
  const current = await read(id);
  if (!current) return current;
  if (current.status === "ended") {
    if (!await redis.get(`calls:cleanup:v1:${current.id}`)) await release(current);
    return current;
  }
  const now = Date.now();
  if (current.expiresAt > now && (current.status !== "ringing" || current.createdAt + RING_MS > now) &&
      Object.values(current.parties).every(p => p.lastSeen + LEASE_MS > now)) return current;
  const removed: string[] = [];
  const next = await mutate(id, call => {
    removed.length = 0;
    if (call.status === "ended") return;
    const time = Date.now();
    for (const [userId, party] of Object.entries(call.parties)) {
      if (party.lastSeen + LEASE_MS <= time) { delete call.parties[userId]; removed.push(userId); }
    }
    if (call.expiresAt <= time || (call.status === "ringing" && call.createdAt + RING_MS <= time) ||
        !Object.keys(call.parties).length || (call.kind === "direct" && removed.length > 0)) {
      call.status = "ended";
      call.endedAt = time;
      call.endReason = call.startedAt === null ? "missed" : "completed";
    }
  });
  if (next.status === "ended") await release(next, removed);
  else await Promise.all(removed.map(async userId => {
    await redis.compareAndDelete(userKey(userId), id);
    if (next.transport !== "p2p") await removeCallParticipant(id, userId);
  }));
  await notifyCall(next).catch(() => { console.warn("Call delivery queued for retry"); });
  return next;
}

async function pointer(key: string) {
  const id = await redis.get(key);
  if (!id) return null;
  const call = await reconcileCall(id);
  if (!call || call.status === "ended") { await redis.compareAndDelete(key, id); return null; }
  return call;
}

export async function ownCall(userId: string) { return pointer(userKey(userId)); }

/** Rechecked on every SFU WebSocket join/reconnect, including refreshed tokens. */
export async function authorizeSfuIdentity(id: string, identity: string) {
  const call = await read(id);
  const now = Date.now();
  if (!call || call.status === "ended" || call.expiresAt <= now || call.transport === "p2p") throw new HttpError(403, "Вам недоступен этот звонок");
  const userId = Object.keys(call.parties).find(user => callIdentity(id, user) === identity);
  const party = userId ? call.parties[userId] : null;
  if (!userId || !party || party.lastSeen + LEASE_MS <= now) throw new HttpError(403, "Вам недоступен этот звонок");
  const rawSession = await redis.get(`session:${party.sessionId}`);
  if (!rawSession || JSON.parse(rawSession).userId !== userId) throw new HttpError(403, "Вам недоступен этот звонок");
  await assertCallAccess(call, userId);
}

export async function resolveCallTarget(kind: CallKind, rawLink: string, userId: string) {
  const link = normalizeLink(rawLink);
  if (kind === "group") {
    const member = await prisma.groupMember.findFirst({ where: { userId, group: { link } }, include: { group: true } });
    if (!member) throw new HttpError(403, "Вы не состоите в этой группе");
    return { chatId: member.groupId, link, title: member.group.name, invitedIds: [userId],
      canStartVideoChat: member.group.ownerId === userId || (member.role === "admin" && member.canStartVideoChat) };
  }
  const peer = await prisma.user.findFirst({ where: { OR: ["link", "link2", "link3", "link4", "link5"].map(key => ({ [key]: link })) },
    select: { id: true, link: true, displayName: true, isBot: true, isSystemAccount: true } });
  if (!peer || peer.id === userId || peer.isBot || peer.isSystemAccount) throw new HttpError(400, "Этому пользователю нельзя позвонить");
  const privacy = await getPrivacySettings(peer.id);
  if (!canUserCall(userId, peer.id, privacy)) throw new HttpError(403, "Пользователь ограничил входящие звонки");
  const chat = await prisma.conversation.findFirst({ where: { type: "direct", isSystem: false,
    AND: [{ participants: { some: { userId } } }, { participants: { some: { userId: peer.id } } }], participants: { every: { userId: { in: [userId, peer.id] } } } }, select: { id: true } });
  if (!chat) throw new HttpError(403, "Сначала откройте личный чат с пользователем");
  return { chatId: chat.id, link: peer.link, title: peer.displayName, invitedIds: [userId, peer.id] };
}

export async function assertCallAccess(call: CallRecord, userId: string) {
  if (call.kind === "group") {
    const member = await prisma.groupMember.findUnique({ where: { groupId_userId: { groupId: call.chatId, userId } } });
    if (!member) throw new HttpError(403, "Вам недоступен этот звонок");
    return;
  }
  if (!call.invitedIds.includes(userId)) throw new HttpError(403, "Вам недоступен этот звонок");
  const chat = await prisma.conversation.findFirst({ where: { id: call.chatId, type: "direct", isSystem: false,
    participants: { some: { userId } } }, select: { id: true } });
  if (!chat) throw new HttpError(403, "Вам недоступен этот звонок");
}

export async function groupCall(link: string, userId: string) {
  const target = await resolveCallTarget("group", link, userId);
  return pointer(threadKey("group", target.chatId));
}

/** One membership query and two batched Redis reads, regardless of group count. */
export async function groupCallActivities(userId: string): Promise<GroupCallActivity[]> {
  const groups = await prisma.groupMember.findMany({ where: { userId }, select: { groupId: true, group: { select: { link: true } } } });
  if (!groups.length) return [];
  const pointers = await redis.mget(...groups.map(member => threadKey("group", member.groupId)));
  const ids = [...new Set(pointers.filter((id): id is string => Boolean(id)))];
  if (!ids.length) return [];
  const records = await redis.mget(...ids.map(recordKey));
  const byId = new Map<string, CallRecord>();
  records.forEach(raw => { if (raw) { const call = JSON.parse(raw) as CallRecord; byId.set(call.id, call); } });
  const now = Date.now();
  return groups.flatMap((member, index) => {
    const call = byId.get(pointers[index] ?? "");
    if (!call || call.kind !== "group" || call.chatId !== member.groupId || call.status !== "active" || call.expiresAt <= now) return [];
    const participantCount = Object.values(call.parties).filter(party => party.lastSeen + LEASE_MS > now).length;
    return participantCount ? [{ id: call.id, link: member.group.link, participantCount, mode: call.mode }] : [];
  });
}

export async function startCall(actor: Actor, kind: CallKind, mode: CallMode, link: string, supportsP2P = false) {
  const target = await resolveCallTarget(kind, link, actor.userId);
  const existing = await pointer(threadKey(kind, target.chatId));
  if (existing) {
    if (kind === "group") return joinCall(actor, existing.id);
    throw new HttpError(409, "В этом чате уже идёт звонок");
  }
  if (kind === "group" && !("canStartVideoChat" in target && target.canStartVideoChat)) throw new HttpError(403, "Нет права начинать видеочат");
  if (await ownCall(actor.userId)) throw new HttpError(409, "Сначала завершите текущий звонок");
  for (const id of target.invitedIds) if (await ownCall(id)) throw new HttpError(409, "Участник уже в другом звонке");
  if (kind === "direct") await assertCallCooldown(actor.userId, target.invitedIds.find(id => id !== actor.userId)!);
  const now = Date.now(), id = randomUUID();
  const transport: CallTransport = kind === "direct" && supportsP2P && p2pCallsConfigured() ? "p2p" : "livekit";
  if (transport === "livekit" && !livekitConfigured()) {
    throw new HttpError(kind === "direct" && p2pCallsConfigured() ? 409 : 503,
      kind === "direct" && p2pCallsConfigured() ? "Обновите приложение для подключения к звонку" : "Звонки пока не настроены");
  }
  const call: CallRecord = { id, kind, mode, transport, status: kind === "direct" ? "ringing" : "active", chatId: target.chatId,
    link: target.link, callerId: actor.userId, invitedIds: target.invitedIds,
    parties: { [actor.userId]: { sessionId: actor.sessionId, lastSeen: now } }, createdAt: now,
    startedAt: kind === "group" ? now : null, expiresAt: now + TTL * 1000, revision: 1 };
  if (transport === "livekit") await createCallRoom(id, kind === "direct" ? 2 : 0);
  const acquired: string[] = [];
  try {
    await redis.set(recordKey(id), JSON.stringify(call), "EX", TTL + 120);
    for (const key of [threadKey(kind, target.chatId), ...target.invitedIds.sort().map(userKey)]) {
      if (!await redis.setIfAbsent(key, id, TTL)) throw new HttpError(409, "Участник уже в другом звонке");
      acquired.push(key);
    }
    await createCallHistory(call);
    await redis.sadd("calls:pending:v1", id);
  } catch (error) {
    await Promise.all(acquired.map(key => redis.compareAndDelete(key, id)));
    await redis.del(recordKey(id));
    if (transport === "livekit") await deleteCallRoom(id);
    throw error;
  }
  await notifyCall(call).catch(() => { console.warn("Call delivery queued for retry"); });
  return call;
}

export async function joinCall(actor: Actor, id: string, supportsP2P = false) {
  const initial = await reconcileCall(id);
  if (!initial || initial.status === "ended") throw new HttpError(410, "Звонок завершён");
  await assertCallAccess(initial, actor.userId);
  const downgrade = initial.transport === "p2p" && !supportsP2P;
  if (downgrade) {
    if (!livekitConfigured()) throw new HttpError(409, "Обновите приложение для подключения к звонку");
    if (initial.parties[actor.userId] && initial.parties[actor.userId].sessionId !== actor.sessionId) throw new HttpError(409, "Звонок открыт на другом устройстве");
    await createCallRoom(id, 2);
  }
  const busy = await ownCall(actor.userId);
  if (busy && busy.id !== id) throw new HttpError(409, "Сначала завершите текущий звонок");
  const reserved = !busy && await redis.setIfAbsent(userKey(actor.userId), id, TTL);
  if (!busy && !reserved) throw new HttpError(409, "Сначала завершите текущий звонок");
  try {
    const call = await mutate(id, state => {
      if (state.status === "ended" || state.expiresAt <= Date.now() || (state.status === "ringing" && state.createdAt + RING_MS <= Date.now())) throw new HttpError(410, "Звонок завершён");
      const party = state.parties[actor.userId];
      if (party && party.sessionId !== actor.sessionId) throw new HttpError(409, "Звонок открыт на другом устройстве");
      if (state.kind === "direct" && actor.userId === state.callerId && state.status === "ringing") throw new HttpError(409, "Ожидаем ответа собеседника");
      state.parties[actor.userId] = { sessionId: actor.sessionId, lastSeen: Date.now() };
      state.status = "active";
      if (downgrade) state.transport = "livekit";
      state.startedAt ??= Date.now();
    });
    await updateCallHistory(call).catch(() => { console.warn("Call history update failed"); });
    if (downgrade) await releaseP2PCall(initial);
    await notifyCall(call);
    return call;
  } catch (error) {
    if (reserved) await redis.compareAndDelete(userKey(actor.userId), id);
    throw error;
  }
}

export async function sessionCallForActor(actor: Actor, id: string) {
  const call = await reconcileCall(id);
  if (!call || call.status === "ended") throw new HttpError(410, "Звонок завершён");
  await assertCallAccess(call, actor.userId);
  if (call.parties[actor.userId]?.sessionId !== actor.sessionId) throw new HttpError(403, "Сначала примите звонок на этом устройстве");
  return call;
}

export async function connectionForCall(actor: Actor, id: string, clientId?: string) {
  const call = await sessionCallForActor(actor, id);
  if (call.transport === "p2p" && !clientId) throw new HttpError(400, "Обновите приложение для подключения к звонку");
  const connection = call.transport === "p2p" ? await p2pConnection(call, actor, clientId!) : await issueCallConnection(id, actor.userId);
  const latest = await read(id);
  if (!latest || latest.status === "ended" || latest.parties[actor.userId]?.sessionId !== actor.sessionId) throw new HttpError(410, "Звонок завершён");
  if ((latest.transport ?? "livekit") !== (call.transport ?? "livekit")) throw new HttpError(409, "Подключение звонка изменилось. Повторите подключение.");
  return connection;
}

export async function heartbeatCall(actor: Actor, id: string) {
  const initial = await reconcileCall(id);
  if (!initial || initial.status === "ended") throw new HttpError(410, "Звонок завершён");
  try { await assertCallAccess(initial, actor.userId); }
  catch (error) {
    if (initial.parties[actor.userId]?.sessionId === actor.sessionId) await leaveCall(actor, id, false);
    throw error;
  }
  return mutate(id, call => {
    if (call.status === "ended") throw new HttpError(410, "Звонок завершён");
    if (call.parties[actor.userId]?.sessionId !== actor.sessionId) throw new HttpError(403, "Звонок открыт на другом устройстве");
    call.parties[actor.userId].lastSeen = Date.now();
  });
}

export async function leaveCall(actor: Actor, id: string, endForAll: boolean) {
  const initial = await reconcileCall(id);
  if (!initial) return null;
  if (!initial.invitedIds.includes(actor.userId) && !initial.parties[actor.userId]) throw new HttpError(403, "Вам недоступен этот звонок");
  if (initial.parties[actor.userId] && initial.parties[actor.userId].sessionId !== actor.sessionId) throw new HttpError(403, "Звонок открыт на другом устройстве");
  if (endForAll && initial.kind === "group") {
    const member = await prisma.groupMember.findUnique({ where: { groupId_userId: { groupId: initial.chatId, userId: actor.userId } }, select: { group: { select: { ownerId: true } } } });
    if (!member || (initial.callerId !== actor.userId && member.group.ownerId !== actor.userId)) throw new HttpError(403, "Недостаточно прав для завершения звонка");
  }
  const call = await mutate(id, state => {
    if (state.status === "ended") return;
    delete state.parties[actor.userId];
    if (state.kind === "direct" || endForAll || !Object.keys(state.parties).length) {
      state.status = "ended";
      state.endedAt = Date.now();
      state.endReason = state.startedAt !== null ? "completed" : actor.userId === state.callerId ? "cancelled" : "declined";
    }
  });
  if (call.status === "ended") await release(call, Object.keys(initial.parties));
  else {
    await redis.compareAndDelete(userKey(actor.userId), id);
    if (call.transport !== "p2p") await removeCallParticipant(id, actor.userId);
  }
  await notifyCall({ ...call, invitedIds: [...new Set([...call.invitedIds, actor.userId])] }).catch(() => { console.warn("Call delivery queued for retry"); });
  return call;
}

export async function endedCallOutcome(actor: Actor, id: string) {
  const call = await read(id);
  if (!call || call.status !== "ended") return null;
  await assertCallAccess(call, actor.userId);
  return { id: call.id, outcome: call.endReason ?? (call.startedAt ? "completed" as const : "missed" as const) };
}

export async function saveCallParticipantAudio(actor: Actor, id: string, peerId: string, audio: ParticipantAudio) {
  const call = await read(id);
  if (!call || call.status === "ended") throw new HttpError(410, "Звонок завершён");
  await assertCallAccess(call, actor.userId);
  if (call.parties[actor.userId]?.sessionId !== actor.sessionId) throw new HttpError(403, "Звонок открыт на другом устройстве");
  if (peerId === actor.userId || (!call.invitedIds.includes(peerId) && !call.parties[peerId])) throw new HttpError(403, "Участник недоступен");
  await writeParticipantAudio(actor.sessionId, peerId, audio);
}

export async function callView(call: CallRecord, actor: Actor): Promise<CallView> {
  await assertCallAccess(call, actor.userId);
  const people = await prisma.user.findMany({ where: { id: { in: [...new Set([...call.invitedIds, ...Object.keys(call.parties)])] } },
    select: { id: true, displayName: true, avatarUrl: true, backgroundUrl: true } });
  const group = call.kind === "group" ? await prisma.group.findUnique({ where: { id: call.chatId }, select: { name: true, link: true, ownerId: true, avatarUrl: true } }) : null;
  const peer = people.find(p => p.id !== actor.userId);
  const contact = call.kind === "direct" && peer ? await prisma.contact.findUnique({ where: { ownerId_peerId: { ownerId: actor.userId, peerId: peer.id } }, select: { alias: true } }) : null;
  const peerName = contact?.alias?.trim() || peer?.displayName || "Eclipse";
  const title = group?.name ?? peerName;
  const peopleById = new Map(people.map(person => [person.id, person]));
  return { id: call.id, kind: call.kind, transport: call.transport ?? "livekit", mode: call.mode, status: call.status, link: group?.link ?? call.link,
    title, ...(group ? { avatarUrl: group.avatarUrl ?? null } : {}), audioPreferences: await readParticipantAudio(actor.sessionId, people.filter(p => p.id !== actor.userId).map(p => p.id)),
    ...(call.kind === "direct" && peer ? { peer: { id: peer.id, name: peerName, avatarUrl: peer.avatarUrl, backgroundUrl: peer.backgroundUrl ?? null } } : {}),
    callerId: call.callerId, createdAt: call.createdAt, startedAt: call.startedAt, expiresAt: call.expiresAt,
    participantCount: Object.keys(call.parties).length,
    participants: Object.keys(call.parties).flatMap(id => {
      const person = peopleById.get(id);
      return person ? [{ id: person.id, identity: callIdentity(call.id, person.id), name: person.displayName, avatarUrl: person.avatarUrl, backgroundUrl: person.backgroundUrl ?? null }] : [];
    }),
    incoming: call.kind === "direct" && call.status === "ringing" && call.callerId !== actor.userId,
    onThisSession: call.parties[actor.userId]?.sessionId === actor.sessionId,
    canEnd: call.kind === "direct" || call.callerId === actor.userId || group?.ownerId === actor.userId };
}

async function deliverCallRealtime(call: CallRecord, ids: string[]) {
  const fingerprint = createHash("sha256").update(`${call.status}:${Object.keys(call.parties).sort().join(",")}`).digest("hex").slice(0, 24);
  return deliverCallOnce(`calls:realtime:v1:${call.id}:${fingerprint}`, () => triggerRealtimeChannels({ channels: ids.map(userPrivateChannel), name: "call:changed", data: { id: call.id, revision: call.revision, status: call.status } }));
}
