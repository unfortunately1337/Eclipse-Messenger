"use client";

import { getActiveE2EUserId, getE2EScopeGeneration } from "./e2e";
import { z } from "zod";
import { V3AuthenticationError, decodeBase64, v3HeaderSchema, type V3Envelope, type V3ExpectedContext, type V3Header } from "@/lib/e2ee-v3-envelope";
import { fingerprintBytes, signingPublicKey } from "./e2ee-v3-crypto";
import { readPeerTrust } from "./peer-key-trust";
import type { SigningEnrollmentCipher, SigningEnrollmentTranscript } from "./e2ee-v3-enrollment";

export type V3SignerBinding = { id: string; ownerId: string; subjectId: string; scopeId: string; rsaFingerprint: string; signingFingerprint: string; signingPublicKey: string; source: "rsa-possession" | "manual"; establishedAt: number };
export type V3PendingEnrollment = { id: string; ownerId: string; transcript: SigningEnrollmentTranscript; cipher: SigningEnrollmentCipher; rsaPublicKey: string; signingPublicKey: string; lastSentAt: number };
export type V3MessageRecord = { id: string; ownerId: string; header: V3Header; signatureHash: string };
export type V3OutboxRecord = { id: string; ownerId: string; contentHash: string; envelope: V3Envelope; wire: { cipherText: string; iv: string; encryptedKeyForSender: string; encryptedKeyForRecipient: string } };
export type V3TrustSnapshot = { version: 3; ownerId: string; recoveryRequired: boolean; bindings: V3SignerBinding[]; floors: Array<{ id: string; ownerId: string; kind: V3Header["kind"]; scopeId: string; version: 3 }>; messages: V3MessageRecord[] };
const names = ["accounts", "bindings", "pending", "floors", "messages", "outbox", "counters"] as const;
type StoreName = typeof names[number];
export const v3StoreKey = (...parts: Array<string | number>) => JSON.stringify(parts);
const accountMarker = (ownerId: string) => `eclipse:e2e:v3-store:${ownerId}`;
export function captureV3Account(ownerId: string) {
  const epoch = getE2EScopeGeneration();
  const check = () => {
    if (!ownerId || epoch !== getE2EScopeGeneration() || (getActiveE2EUserId() && getActiveE2EUserId() !== ownerId)) throw new V3AuthenticationError("identity", "Аккаунт изменился во время проверки сообщения v3");
  };
  check(); return check;
}
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new V3AuthenticationError("identity", "Для сообщений v3 требуется защищённое локальное хранилище"));
    const request = indexedDB.open("EclipseV3Trust", 1);
    request.onupgradeneeded = () => { for (const name of names) request.result.createObjectStore(name, { keyPath: "id" }); };
    request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); resolve(request.result); };
    request.onerror = () => reject(new V3AuthenticationError("identity", "Не удалось открыть хранилище подписей v3"));
  });
}
/** Work must be synchronous; crypto and network are deliberately outside IndexedDB transactions. */
async function transaction<T>(ownerId: string, stores: StoreName[], mode: IDBTransactionMode, work: (tx: IDBTransaction, finish: (value: T) => void, fail: (error: unknown) => void) => void) {
  const check = captureV3Account(ownerId), db = await openDatabase();
  try {
    check();
    const result = await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode); let value: T, failure: unknown;
      const fail = (error: unknown) => { failure = error; tx.abort(); };
      try { work(tx, result => { try { check(); value = result; } catch (error) { fail(error); } }, fail); }
      catch (error) { fail(error); }
      tx.oncomplete = () => resolve(value); tx.onabort = tx.onerror = () => reject(failure ?? new V3AuthenticationError("identity", "Не удалось сохранить состояние v3"));
    });
    check(); return result;
  } finally { db.close(); }
}
export async function ensureV3Store(ownerId: string) {
  const account = await transaction<{ id: string; installationId: string; recoveryRequired: boolean }>(ownerId, ["accounts"], "readwrite", (tx, finish) => {
    const store = tx.objectStore("accounts"), request = store.get(ownerId);
    request.onsuccess = () => {
      let marker: string | null = null;
      try { if (typeof localStorage !== "undefined") marker = localStorage.getItem(accountMarker(ownerId)); } catch {}
      const result = request.result ?? { id: ownerId, installationId: crypto.randomUUID(), recoveryRequired: Boolean(marker) };
      if (marker && marker !== result.installationId) result.recoveryRequired = true;
      store.put(result); finish(result);
    };
  });
  try { if (typeof localStorage !== "undefined") localStorage.setItem(accountMarker(ownerId), account.installationId); } catch {}
  return account;
}
export async function readV3Binding(ownerId: string, subjectId: string, scopeId: string, rsaFingerprint: string) {
  await ensureV3Store(ownerId);
  return transaction<V3SignerBinding | null>(ownerId, ["bindings"], "readonly", (tx, finish) => {
    const request = tx.objectStore("bindings").get(v3StoreKey(ownerId, subjectId, scopeId, rsaFingerprint));
    request.onsuccess = () => finish(request.result ?? null);
  });
}
/** Only call after the RSA-possession proof or an independently compared complete safety code. */
export async function establishV3Binding(input: Omit<V3SignerBinding, "id" | "establishedAt">) {
  await ensureV3Store(input.ownerId);
  return transaction<V3SignerBinding>(input.ownerId, ["bindings", "pending"], "readwrite", (tx, finish, fail) => {
    const store = tx.objectStore("bindings"), id = v3StoreKey(input.ownerId, input.subjectId, input.scopeId, input.rsaFingerprint), request = store.get(id);
    request.onsuccess = () => {
      const existing = request.result as V3SignerBinding | undefined;
      if (existing && (existing.signingFingerprint !== input.signingFingerprint || existing.signingPublicKey !== input.signingPublicKey)) return fail(new V3AuthenticationError("identity", "Ключ подписи закреплённой RSA-идентичности изменился"));
      const result = existing ?? { ...input, id, establishedAt: Date.now() }; store.put(result);
      tx.objectStore("pending").delete(v3StoreKey(input.ownerId, input.subjectId, input.scopeId, input.rsaFingerprint, input.signingFingerprint)); finish(result);
    };
  });
}
export async function saveV3Enrollment(input: Omit<V3PendingEnrollment, "id">) {
  await ensureV3Store(input.ownerId);
  return transaction<V3PendingEnrollment>(input.ownerId, ["pending"], "readwrite", (tx, finish) => {
    const t = input.transcript, id = v3StoreKey(input.ownerId, t.subjectId, t.scopeId, t.rsaFingerprint, t.signingFingerprint), store = tx.objectStore("pending"), request = store.get(id);
    request.onsuccess = () => {
      const result: V3PendingEnrollment = request.result?.transcript.expiresAt > Date.now() ? request.result : { ...input, id };
      store.put(result); finish(result);
    };
  });
}
export async function listV3Enrollments(ownerId: string) {
  await ensureV3Store(ownerId);
  return transaction<V3PendingEnrollment[]>(ownerId, ["pending"], "readonly", (tx, finish) => {
    const request = tx.objectStore("pending").getAll(); request.onsuccess = () => finish((request.result as V3PendingEnrollment[]).filter(row => row.ownerId === ownerId));
  });
}
export async function readV3Enrollment(ownerId: string, subjectId: string, scopeId: string, rsaFingerprint: string, signingFingerprint: string) {
  return transaction<V3PendingEnrollment | null>(ownerId, ["pending"], "readonly", (tx, finish) => {
    const request = tx.objectStore("pending").get(v3StoreKey(ownerId, subjectId, scopeId, rsaFingerprint, signingFingerprint));
    request.onsuccess = () => finish(request.result?.transcript.expiresAt > Date.now() ? request.result : null);
  });
}
export async function removeV3Enrollment(ownerId: string, enrollment: V3PendingEnrollment) {
  if (enrollment.ownerId !== ownerId) throw new V3AuthenticationError("identity", "Запрос относится к другому аккаунту");
  return transaction<void>(ownerId, ["pending"], "readwrite", (tx, finish) => { tx.objectStore("pending").delete(enrollment.id); finish(); });
}
export async function readV3Message(ownerId: string, scopeId: string, messageId: string) {
  await ensureV3Store(ownerId);
  return transaction<V3MessageRecord | null>(ownerId, ["messages"], "readonly", (tx, finish) => {
    const request = tx.objectStore("messages").get(v3StoreKey(ownerId, scopeId, messageId)); request.onsuccess = () => finish(request.result ?? null);
  });
}
export async function registerVerifiedV3Message(ownerId: string, envelope: V3Envelope, expected: V3ExpectedContext) {
  await ensureV3Store(ownerId);
  const signatureHash = await fingerprintBytes(new TextEncoder().encode(envelope.signature));
  return transaction<void>(ownerId, ["floors", "messages"], "readwrite", (tx, finish, fail) => {
    const store = tx.objectStore("messages"), id = v3StoreKey(ownerId, envelope.scopeId, envelope.messageId), request = store.get(id);
    request.onsuccess = () => {
      const existing = request.result as V3MessageRecord | undefined;
      if (existing && (existing.header.senderId !== envelope.senderId || existing.header.kind !== envelope.kind || existing.header.revision > envelope.revision ||
          (existing.header.revision === envelope.revision && existing.signatureHash !== signatureHash))) return fail(new V3AuthenticationError("replay", "Обнаружен повтор старой версии или подмена подписанного сообщения"));
      const header = v3HeaderSchema.parse(Object.fromEntries(Object.keys(v3HeaderSchema.shape).map(key => [key, envelope[key as keyof V3Header]])));
      store.put({ id, ownerId, header, signatureHash } satisfies V3MessageRecord);
      tx.objectStore("floors").put({ id: v3StoreKey(ownerId, expected.kind, expected.scopeId), ownerId, kind: expected.kind, scopeId: expected.scopeId, version: 3 }); finish();
    };
  });
}
export async function requireV3ForNewMessage(ownerId: string, expected: V3ExpectedContext, isV3: boolean) {
  if (isV3) return;
  await ensureV3Store(ownerId);
  if (expected.purpose === "realtime") throw new V3AuthenticationError("downgrade", "Новое сообщение использует устаревший протокол без подписи. Попросите собеседника обновить Eclipse");
  if (expected.messageId && await readV3Message(ownerId, expected.scopeId, expected.messageId)) {
    throw new V3AuthenticationError("downgrade", "Проверенное сообщение v3 заменено неподписанной версией. Содержимое не показано");
  }
}
export async function sealV3Outbox(ownerId: string, contentHash: string, create: () => Promise<V3OutboxRecord["wire"] & { envelope: V3Envelope }>) {
  const check = captureV3Account(ownerId);
  const state = await ensureV3Store(ownerId);
  if (state.recoveryRequired) throw new V3AuthenticationError("pending", "Хранилище подписей потеряно. Восстановите доверие с другого устройства по QR");
  const prepared = await create(), e = prepared.envelope, id = v3StoreKey(ownerId, e.scopeId, e.messageId, e.revision);
  check();
  return transaction<V3OutboxRecord>(ownerId, ["outbox", "floors"], "readwrite", (tx, finish, fail) => {
    const store = tx.objectStore("outbox"), request = store.get(id);
    request.onsuccess = () => {
      const existing = request.result as V3OutboxRecord | undefined;
      if (existing && existing.contentHash !== contentHash) return fail(new V3AuthenticationError("replay", "Этот идентификатор уже использован для другого сообщения"));
      const result: V3OutboxRecord = existing ?? { id, ownerId, contentHash, envelope: e, wire: { cipherText: prepared.cipherText, iv: prepared.iv, encryptedKeyForSender: prepared.encryptedKeyForSender, encryptedKeyForRecipient: prepared.encryptedKeyForRecipient } };
      if (!existing) store.put(result);
      tx.objectStore("floors").put({ id: v3StoreKey(ownerId, e.kind, e.scopeId), ownerId, kind: e.kind, scopeId: e.scopeId, version: 3 }); finish(result);
    };
  });
}
export async function allocateV3EditRevision(ownerId: string, scopeId: string, messageId: string) {
  const state = await ensureV3Store(ownerId);
  if (state.recoveryRequired) throw new V3AuthenticationError("pending", "Сначала восстановите историю подписей по QR");
  return transaction<number>(ownerId, ["counters", "messages"], "readwrite", (tx, finish) => {
    const id = v3StoreKey(ownerId, scopeId, messageId), store = tx.objectStore("counters"), request = store.get(id);
    request.onsuccess = () => {
      const counter = request.result?.revision ?? 0, message = tx.objectStore("messages").get(id);
      message.onsuccess = () => { const next = Math.max(counter, message.result?.header.revision ?? 0) + 1; store.put({ id, ownerId, revision: next }); finish(next); };
    };
  });
}
export async function exportV3Trust(ownerId: string): Promise<V3TrustSnapshot> {
  const state = await ensureV3Store(ownerId);
  return transaction<V3TrustSnapshot>(ownerId, ["bindings", "floors", "messages"], "readonly", (tx, finish) => {
    const bindings = tx.objectStore("bindings").getAll(), floors = tx.objectStore("floors").getAll(), messages = tx.objectStore("messages").getAll();
    messages.onsuccess = () => finish({ version: 3, ownerId, recoveryRequired: state.recoveryRequired,
      bindings: bindings.result.filter((row: V3SignerBinding) => row.ownerId === ownerId && row.scopeId === "account"), floors: floors.result.filter(row => row.ownerId === ownerId && row.kind !== "secret"),
      messages: messages.result.filter((row: V3MessageRecord) => row.ownerId === ownerId && row.header.kind !== "secret" && row.header.revision > 0) });
  });
}

const hash = z.string().regex(/^[0-9a-f]{64}$/), id = z.string().min(1).max(256);
export const v3TrustSnapshotSchema = z.object({
  version: z.literal(3), ownerId: id, recoveryRequired: z.boolean(),
  bindings: z.array(z.object({ id: z.string().max(1000), ownerId: id, subjectId: id, scopeId: z.literal("account"), rsaFingerprint: hash,
    signingFingerprint: hash, signingPublicKey: z.string().length(44), source: z.enum(["rsa-possession", "manual"]), establishedAt: z.number().int().positive() }).strict()).max(5000),
  floors: z.array(z.object({ id: z.string().max(1000), ownerId: id, kind: z.enum(["direct", "saved", "group", "channel"]), scopeId: id, version: z.literal(3) }).strict()).max(5000),
  messages: z.array(z.object({ id: z.string().max(1000), ownerId: id, header: v3HeaderSchema, signatureHash: hash }).strict()).max(10000),
}).strict();
/** Input must come from the authenticated QR transfer, never a server key-directory response. */
export async function importV3Trust(ownerId: string, raw: unknown) {
  const snapshot = v3TrustSnapshotSchema.parse(raw), check = captureV3Account(ownerId);
  if (snapshot.ownerId !== ownerId || [...snapshot.bindings, ...snapshot.floors, ...snapshot.messages].some(row => row.ownerId !== ownerId) || snapshot.messages.some(row => row.header.kind === "secret")) throw new V3AuthenticationError("identity", "Перенос подписей принадлежит другому аккаунту");
  for (const binding of snapshot.bindings) {
    await signingPublicKey(binding.signingPublicKey);
    if (await fingerprintBytes(decodeBase64(binding.signingPublicKey)) !== binding.signingFingerprint) throw new V3AuthenticationError("identity", "Отпечаток ключа подписи в переносе повреждён");
    const peer = await readPeerTrust(ownerId, binding.subjectId);
    if (!peer || ![peer, ...(peer.previousKeys ?? [])].some(key => key.fingerprint === binding.rsaFingerprint)) throw new V3AuthenticationError("identity", "Ключ подписи не связан с перенесённым доверием RSA");
  }
  const state = await ensureV3Store(ownerId); check();
  return transaction<void>(ownerId, ["accounts", "bindings", "floors", "messages"], "readwrite", (tx, finish, fail) => {
    for (const binding of snapshot.bindings) {
      const store = tx.objectStore("bindings"), key = v3StoreKey(ownerId, binding.subjectId, binding.scopeId, binding.rsaFingerprint), request = store.get(key);
      request.onsuccess = () => {
        if (request.result && request.result.signingFingerprint !== binding.signingFingerprint) return fail(new V3AuthenticationError("identity", "Перенос конфликтует с закреплённым ключом подписи"));
        store.put({ ...binding, id: key });
      };
    }
    for (const floor of snapshot.floors) tx.objectStore("floors").put({ ...floor, id: v3StoreKey(ownerId, floor.kind, floor.scopeId) });
    for (const message of snapshot.messages) {
      const store = tx.objectStore("messages"), key = v3StoreKey(ownerId, message.header.scopeId, message.header.messageId), request = store.get(key);
      request.onsuccess = () => {
        const existing = request.result as V3MessageRecord | undefined;
        if (existing?.header.revision === message.header.revision && existing.signatureHash !== message.signatureHash) return fail(new V3AuthenticationError("replay", "Перенос содержит конфликтующие версии сообщения"));
        if (!existing || existing.header.revision < message.header.revision) store.put({ ...message, id: key });
      };
    }
    tx.objectStore("accounts").put({ ...state, recoveryRequired: snapshot.recoveryRequired }); finish();
  });
}
