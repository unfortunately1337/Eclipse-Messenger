"use client";

import { decryptMessageWithPrivateKey } from "./e2e";
import { createDeviceSigningIdentity, type V3SigningIdentity } from "./e2ee-v3-crypto";

type DeviceKey = {
  id: string; ownerId: string; publicKeyBase64: string; privateKey: CryptoKey;
  chatId?: string; peerPublicKey?: string; expiresAt: number;
  signing?: V3SigningIdentity;
};
export type SecretCrypto = { version: number; ownKeyId: string | null; ownPublicKey: string | null };
type SecretChatPin = { id: string; ownerId: string; chatId: string; ownKeyId: string; peerPublicKey?: string; verifiedAt?: number | null; expiresAt: number };
export function requireSecretV2(info: SecretCrypto | null | undefined): asserts info is SecretCrypto {
  if (info?.version !== 2) throw new Error("Отправка в секретный чат со старой или неизвестной версией запрещена. Создайте новый секретный чат");
}
const PREFIX = "secret:v2:";
let generation = 0;
if (typeof window !== "undefined") {
  window.addEventListener("eclipse:e2e-scope-changed", () => { generation += 1; });
  const prune = () => { void deleteSecretDeviceKeys(null).catch(() => {}); };
  window.addEventListener("pageshow", prune);
  window.setInterval(prune, 30_000);
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("Для секретного чата необходимо локальное хранилище ключей"));
    const request = indexedDB.open("EclipseSecretDeviceKeys", 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("keys")) request.result.createObjectStore("keys", { keyPath: "id" });
      if (!request.result.objectStoreNames.contains("chats")) request.result.createObjectStore("chats", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function read(id: string, ownerId: string): Promise<DeviceKey> {
  const epoch = generation;
  const db = await openDatabase();
  try {
    const record = await new Promise<DeviceKey | undefined>((resolve, reject) => {
      const request = db.transaction("keys").objectStore("keys").get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (epoch !== generation || !record || record.ownerId !== ownerId || record.expiresAt <= Date.now()) {
      throw new Error("Ключ секретного чата недоступен на этом устройстве. Создайте новый секретный чат");
    }
    return record;
  } finally { db.close(); }
}

async function save(record: DeviceKey, enforcePin = false) {
  const epoch = generation;
  const db = await openDatabase();
  try {
    if (epoch !== generation) throw new Error("Аккаунт изменился во время сохранения ключа");
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["keys", "chats"], "readwrite");
      const store = tx.objectStore("keys");
      if (enforcePin) {
        // Recheck the pin within the write transaction: two tabs must not
        // both observe an empty pin and overwrite each other's decision.
        const request = store.get(record.id);
        request.onsuccess = () => {
          const existing = request.result as DeviceKey | undefined;
          if (epoch !== generation || !existing || existing.expiresAt <= Date.now() || existing.ownerId !== record.ownerId ||
              existing.publicKeyBase64 !== record.publicKeyBase64 ||
              (existing.chatId && existing.chatId !== record.chatId) ||
              (existing.peerPublicKey && existing.peerPublicKey !== record.peerPublicKey)) {
            tx.abort();
            return;
          }
          const chats = tx.objectStore("chats");
          const id = JSON.stringify([record.ownerId, record.chatId]);
          const pin = chats.get(id);
          pin.onsuccess = () => {
            const established = pin.result as SecretChatPin | undefined;
            if (established && (established.ownKeyId !== record.id || (established.peerPublicKey && established.peerPublicKey !== record.peerPublicKey))) {
              tx.abort(); return;
            }
            chats.put({ id, ownerId: record.ownerId, chatId: record.chatId, ownKeyId: record.id, peerPublicKey: record.peerPublicKey, verifiedAt: established?.verifiedAt ?? null, expiresAt: Math.min(existing.expiresAt, record.expiresAt) });
            store.put({ ...record, signing: existing.signing ?? record.signing, expiresAt: Math.min(existing.expiresAt, record.expiresAt) });
          };
        };
      } else { store.put(record); }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function createSecretDeviceKey(ownerId: string) {
  if (!ownerId) throw new Error("Не удалось определить аккаунт");
  const epoch = generation;
  const pair = await crypto.subtle.generateKey(
    { name: "RSA-OAEP", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    false, ["encrypt", "decrypt"],
  );
  const bytes = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
  const publicKeyBase64 = btoa(String.fromCharCode(...bytes));
  if (epoch !== generation) throw new Error("Аккаунт изменился во время создания ключа");
  const record: DeviceKey = {
    id: crypto.randomUUID(), ownerId, publicKeyBase64, privateKey: pair.privateKey,
    expiresAt: Date.now() + 31 * 86400_000,
  };
  await save(record);
  return { deviceKeyId: record.id, devicePublicKey: publicKeyBase64 };
}

export async function bindSecretDeviceKey(ownerId: string, chatId: string, info: SecretCrypto, peerKey: string | null, expiresAt?: string | null) {
  requireSecretV2(info);
  if (!info.ownKeyId || !info.ownPublicKey) throw new Error("Ключ устройства не зарегистрирован");
  const record = await read(info.ownKeyId, ownerId);
  if (record.publicKeyBase64 !== info.ownPublicKey || (record.chatId && record.chatId !== chatId)) {
    throw new Error("Ключ секретного чата изменился. Создайте новый чат и сравните код защиты");
  }
  if (record.peerPublicKey && peerKey && record.peerPublicKey !== peerKey) {
    throw new Error("Ключ собеседника изменился. Отправка в этот секретный чат заблокирована");
  }
  const deadline = expiresAt ? Date.parse(expiresAt) : record.expiresAt;
  if (!Number.isFinite(deadline) || deadline <= Date.now()) throw new Error("Секретный чат истёк");
  // A refresh may shorten the lifetime, but cannot restore a previously
  // expired identity or extend an already established local deadline.
  await save({ ...record, chatId, peerPublicKey: peerKey ?? record.peerPublicKey, expiresAt: Math.min(record.expiresAt, deadline) }, true);
}

/** Called for every secret send, including edits. Never fall back to account keys. */
export async function requireSecretSendIdentity(ownerId: string, chatId: string, info: SecretCrypto | null | undefined, peerKey: string | null, expiresAt?: string | null) {
  requireSecretV2(info);
  if (!peerKey) throw new Error("Ключи устройств секретного чата ещё не согласованы");
  await bindSecretDeviceKey(ownerId, chatId, info, peerKey, expiresAt);
  return loadSecretDeviceIdentity(ownerId, info);
}

export async function loadSecretDeviceIdentity(ownerId: string, info: SecretCrypto) {
  if (info.version !== 2 || !info.ownKeyId) throw new Error("Ключ секретного чата не зарегистрирован");
  const record = await read(info.ownKeyId, ownerId);
  if (info.ownPublicKey !== record.publicKeyBase64) throw new Error("Ключ секретного чата изменился");
  return { privateKey: record.privateKey, publicKeyBase64: record.publicKeyBase64 };
}

/** Add a nonextractable signing key without replacing an existing device's RSA key. */
export async function loadSecretV3Identity(ownerId: string, chatId: string) {
  const epoch = generation, db = await openDatabase();
  let pin: SecretChatPin | undefined;
  try {
    pin = await new Promise((resolve, reject) => {
      const request = db.transaction("chats").objectStore("chats").get(JSON.stringify([ownerId, chatId]));
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
  if (epoch !== generation || !pin || pin.expiresAt <= Date.now()) throw new Error("Секретный чат недоступен на этом устройстве");
  const record = await read(pin.ownKeyId, ownerId);
  if (record.signing) return { ...record, signing: record.signing };
  const signing = await createDeviceSigningIdentity(), writer = await openDatabase();
  try {
    return await new Promise<DeviceKey & { signing: V3SigningIdentity }>((resolve, reject) => {
      const tx = writer.transaction("keys", "readwrite"), store = tx.objectStore("keys"), request = store.get(record.id);
      let result: DeviceKey & { signing: V3SigningIdentity };
      request.onsuccess = () => {
        const current = request.result as DeviceKey | undefined;
        if (epoch !== generation || !current || current.ownerId !== ownerId || current.chatId !== chatId || current.expiresAt <= Date.now()) { tx.abort(); return; }
        result = { ...current, signing: current.signing ?? signing }; store.put(result);
      };
      tx.oncomplete = () => resolve(result); tx.onerror = tx.onabort = () => reject(new Error("Ключи секретного чата изменились"));
    });
  } finally { writer.close(); }
}

export function isSecretDeviceEnvelope(encryptedKey: string) { return encryptedKey.startsWith(PREFIX); }
export function secretEncryptionContext(chatId: string) { return `eclipse-secret-v2:${chatId}`; }
export async function decryptSecretDeviceMessage(ownerId: string, params: { cipherText: string; iv: string; encryptedKey: string; expected?: import("@/lib/e2ee-v3-envelope").V3ExpectedContext }) {
  const parts = params.encryptedKey.slice(PREFIX.length).split(":");
  if (!isSecretDeviceEnvelope(params.encryptedKey) || parts.length !== 2 || !/^[0-9a-f-]{36}$/.test(parts[0])) throw new Error("Некорректный конверт секретного чата");
  const epoch = generation;
  const record = await read(parts[0], ownerId);
  if (!record.chatId) throw new Error("Ключ не привязан к секретному чату");
  const text = await decryptMessageWithPrivateKey({ ...params, privateKey: record.privateKey, encryptedKey: parts[1], context: secretEncryptionContext(record.chatId) });
  if (epoch !== generation || record.expiresAt <= Date.now()) throw new Error("Секретный чат недоступен после смены аккаунта или истечения срока");
  return text;
}

// null removes only expired records, including those from an inactive account.
export async function deleteSecretDeviceKeys(ownerId: string | null, chatId?: string) {
  if (ownerId !== null) generation += 1;
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["keys", "chats"], "readwrite");
      const pins = tx.objectStore("chats").openCursor();
      pins.onsuccess = () => {
        const cursor = pins.result;
        if (!cursor) return;
        const pin = cursor.value;
        if ((ownerId !== null && pin.ownerId === ownerId && (!chatId || pin.chatId === chatId)) || pin.expiresAt <= Date.now()) cursor.delete();
        cursor.continue();
      };
      const request = tx.objectStore("keys").openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const record = cursor.value as DeviceKey;
        if ((record.ownerId === ownerId && (!chatId || record.chatId === chatId)) || record.expiresAt <= Date.now()) cursor.delete();
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function secretSafetyCode(chatId: string, publicKeys: string[]) {
  if (publicKeys.length !== 2 || publicKeys.some(key => !key)) throw new Error("Ключи ещё не согласованы");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(
    JSON.stringify(["eclipse-secret-safety-v2", chatId, ...publicKeys.slice().sort()]),
  )));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("").match(/.{1,4}/g)!.join(" ");
}

export async function readSecretChatVerification(ownerId: string, chatId: string) {
  const epoch = generation, db = await openDatabase();
  try {
    const pin = await new Promise<SecretChatPin | undefined>((resolve, reject) => {
      const request = db.transaction("chats").objectStore("chats").get(JSON.stringify([ownerId, chatId]));
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    if (epoch !== generation) throw new Error("Аккаунт изменился во время проверки ключа");
    return pin && pin.expiresAt > Date.now() ? pin.verifiedAt ?? null : null;
  } finally { db.close(); }
}

export async function verifySecretChatCode(ownerId: string, chatId: string, ownPublicKey: string, peerPublicKey: string, comparedCode: string) {
  const epoch = generation;
  if (comparedCode.replace(/\s/g, "").toLowerCase() !== (await secretSafetyCode(chatId, [ownPublicKey, peerPublicKey])).replace(/\s/g, "")) throw new Error("Код защиты не совпадает");
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["chats", "keys"], "readwrite");
      const store = tx.objectStore("chats"), request = store.get(JSON.stringify([ownerId, chatId]));
      request.onsuccess = () => {
        const pin = request.result as SecretChatPin | undefined;
        if (epoch !== generation || !pin || pin.peerPublicKey !== peerPublicKey || pin.expiresAt <= Date.now()) { tx.abort(); return; }
        const key = tx.objectStore("keys").get(pin.ownKeyId);
        key.onsuccess = () => {
          const own = key.result as DeviceKey | undefined;
          if (epoch !== generation || !own || own.ownerId !== ownerId || own.publicKeyBase64 !== ownPublicKey || own.expiresAt <= Date.now()) { tx.abort(); return; }
          store.put({ ...pin, verifiedAt: Date.now() });
        };
      };
      tx.oncomplete = () => resolve(); tx.onabort = tx.onerror = () => reject(new Error("Ключи изменились или недоступны. Повторите проверку"));
    });
  } finally { db.close(); }
}
