"use client";

import { getActiveE2EUserId, getE2EScopeGeneration } from "./e2e";

export type KeyCandidate = { publicKey: string; fingerprint: string };
export type PeerKeyTrust = KeyCandidate & {
  id: string; ownerId: string; peerId: string; firstSeenAt: number;
  verifiedAt: number | null; pending: KeyCandidate | null;
  previousKeys?: KeyCandidate[];
};
export type TrustSnapshot = { version: 1; ownerId: string; recoveryRequired?: boolean; peers: PeerKeyTrust[]; aliases: Array<{ link: string; peerId: string }> };
type Account = { id: string; installationId: string; recoveryRequired: boolean };
export class KeyTrustError extends Error {
  constructor(public readonly code: "changed" | "recovery" | "storage" | "identity" | "scope", message: string) {
    super(message); this.name = "KeyTrustError";
  }
}
const idFor = (ownerId: string, peerId: string) => JSON.stringify([ownerId, peerId]);
const markerFor = (ownerId: string) => `eclipse:e2e:trust-store:${ownerId}`;
const normalizeLink = (link: string) => link.replace(/^@/, "").trim().toLowerCase();
let channel: BroadcastChannel | undefined;
function notify(ownerId: string, peerId?: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("eclipse:e2e-trust-changed"));
  if (typeof BroadcastChannel !== "undefined") {
    if (!channel) {
      channel = new BroadcastChannel("eclipse:e2e-trust:v1");
      channel.onmessage = () => window.dispatchEvent(new Event("eclipse:e2e-trust-changed"));
    }
    channel.postMessage({ ownerId, peerId });
  }
}
// Subscribe even in a tab which has not written a pin yet. Messages only invalidate UI;
// every security decision reads IndexedDB again, never a broadcast or memory cache.
export function subscribePeerTrust(listener: () => void) {
  if (typeof window === "undefined") return () => {};
  if (!channel && typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel("eclipse:e2e-trust:v1");
    channel.onmessage = () => window.dispatchEvent(new Event("eclipse:e2e-trust-changed"));
  }
  window.addEventListener("eclipse:e2e-trust-changed", listener);
  return () => window.removeEventListener("eclipse:e2e-trust-changed", listener);
}
function scope(ownerId: string) {
  if (!ownerId || (getActiveE2EUserId() && getActiveE2EUserId() !== ownerId)) throw new KeyTrustError("scope", "Аккаунт изменился во время проверки ключа");
  const epoch = getE2EScopeGeneration();
  return () => {
    if (epoch !== getE2EScopeGeneration() || (getActiveE2EUserId() && getActiveE2EUserId() !== ownerId)) throw new KeyTrustError("scope", "Аккаунт изменился во время проверки ключа");
  };
}
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new KeyTrustError("storage", "Для проверки ключей требуется IndexedDB. Отправка заблокирована"));
    const request = indexedDB.open("EclipsePeerKeyTrust", 1);
    request.onupgradeneeded = () => {
      for (const name of ["peers", "accounts", "aliases"]) request.result.createObjectStore(name, { keyPath: "id" });
    };
    let blocked = false;
    request.onsuccess = () => { if (blocked) request.result.close(); else resolve(request.result); };
    request.onerror = () => reject(new KeyTrustError("storage", "Не удалось открыть хранилище доверенных ключей"));
    request.onblocked = () => { blocked = true; reject(new KeyTrustError("storage", "Закройте старые вкладки, чтобы открыть хранилище ключей")); };
  });
}
function marker(ownerId: string) {
  try { return typeof localStorage === "undefined" ? null : localStorage.getItem(markerFor(ownerId)); } catch { return null; }
}
function rememberMarker(ownerId: string, installationId: string) {
  try { if (typeof localStorage !== "undefined" && marker(ownerId) !== installationId) localStorage.setItem(markerFor(ownerId), installationId); } catch { /* IndexedDB remains authoritative. */ }
}
async function account(ownerId: string) {
  const assertScope = scope(ownerId);
  const db = await openDatabase();
  try {
    const value = await new Promise<Account>((resolve, reject) => {
      const tx = db.transaction("accounts", "readwrite");
      const store = tx.objectStore("accounts");
      const request = store.get(ownerId);
      let result: Account;
      request.onsuccess = () => {
        try {
          assertScope();
          const remembered = marker(ownerId);
          const existing = request.result as Account | undefined;
          result = existing ?? { id: ownerId, installationId: crypto.randomUUID(), recoveryRequired: Boolean(remembered) };
          if (remembered && remembered !== result.installationId) result = { ...result, recoveryRequired: true };
          if (!existing || existing.recoveryRequired !== result.recoveryRequired) store.put(result);
        } catch (error) { reject(error); tx.abort(); }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = tx.onerror = () => reject(new KeyTrustError("storage", "Не удалось проверить хранилище доверия"));
    });
    assertScope(); rememberMarker(ownerId, value.installationId); return value;
  } finally { db.close(); }
}

export async function publicKeyFingerprint(publicKey: string): Promise<KeyCandidate> {
  if (!publicKey || publicKey.length > 20000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(publicKey)) throw new Error("Некорректный публичный ключ");
  const bytes = Uint8Array.from(atob(publicKey), char => char.charCodeAt(0));
  const key = await crypto.subtle.importKey("spki", bytes, { name: "RSA-OAEP", hash: "SHA-256" }, true, ["encrypt"]);
  if ((key.algorithm as RsaHashedKeyAlgorithm).modulusLength < 2048) throw new Error("Недопустимый размер RSA-ключа");
  const canonical = new Uint8Array(await crypto.subtle.exportKey("spki", key));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", canonical));
  return { publicKey: btoa(Array.from(canonical, byte => String.fromCharCode(byte)).join("")), fingerprint: Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("") };
}

/** One transaction serializes TOFU, pending changes and handle-to-account bindings across tabs. */
export async function observePeerKey(ownerId: string, peerId: string, publicKey: string, link?: string): Promise<PeerKeyTrust> {
  const assertScope = scope(ownerId);
  if (!peerId || peerId === ownerId) throw new Error("Не указан собеседник для проверки ключа");
  const candidate = await publicKeyFingerprint(publicKey);
  const state = await account(ownerId);
  assertScope();
  const db = await openDatabase();
  let changed = false;
  try {
    const record = await new Promise<PeerKeyTrust>((resolve, reject) => {
      const tx = db.transaction(["peers", "aliases", "accounts"], "readwrite");
      const peers = tx.objectStore("peers");
      let result: PeerKeyTrust;
      let failure: unknown;
      const stop = (error: unknown) => { failure = error; tx.abort(); };
      const read = () => {
        const request = peers.get(idFor(ownerId, peerId));
        request.onsuccess = () => {
          try {
            assertScope();
            result = request.result;
            if (!result) {
              if (state.recoveryRequired) throw new KeyTrustError("recovery", "Хранилище доверия было потеряно. Перенесите ключи по QR с доверенного устройства или сравните код защиты заново");
              result = { ...candidate, id: idFor(ownerId, peerId), ownerId, peerId, firstSeenAt: Date.now(), verifiedAt: null, pending: null };
              changed = true;
            } else if (result.fingerprint !== candidate.fingerprint) {
              if (result.pending?.fingerprint !== candidate.fingerprint) { result = { ...result, pending: candidate }; changed = true; }
            }
            if (changed) peers.put(result);
          } catch (error) { stop(error); }
        };
      };
      if (link) {
        const aliases = tx.objectStore("aliases"), normalized = normalizeLink(link);
        const request = aliases.get(idFor(ownerId, normalized));
        request.onsuccess = () => {
          if (request.result && request.result.peerId !== peerId) return stop(new KeyTrustError("identity", "За этим именем теперь другой аккаунт. Отправка заблокирована до независимой проверки личности"));
          if (!request.result) aliases.put({ id: idFor(ownerId, normalized), ownerId, link: normalized, peerId });
          read();
        };
      } else read();
      tx.oncomplete = () => resolve(result);
      tx.onabort = tx.onerror = () => reject(failure ?? new KeyTrustError("storage", "Не удалось сохранить доверенный ключ"));
    });
    assertScope(); if (changed) notify(ownerId, peerId); return record;
  } finally { db.close(); }
}

export async function requireTrustedPeerKey(ownerId: string, peerId: string, publicKey: string, link?: string, observedPin?: string) {
  // A user may approve a rotation in another tab while this conversation still
  // contains its old, previously trusted snapshot. Use only the new durable pin;
  // never promote a cache value or dismiss an outstanding change notification.
  if (observedPin) {
    const [candidate, current] = await Promise.all([publicKeyFingerprint(publicKey), readPeerTrust(ownerId, peerId)]);
    if (current && !current.pending && candidate.fingerprint === observedPin && current.fingerprint !== observedPin) publicKey = current.publicKey;
  }
  const trust = await observePeerKey(ownerId, peerId, publicKey, link);
  if (trust.pending) throw new KeyTrustError("changed", "Ключ собеседника изменился. Отправка заблокирована: откройте проверку ключа в профиле");
  return trust.publicKey;
}

/** A server must not bypass an established human identity by relabelling it as a plaintext bot/group. */
export async function requirePinnedDirectTransport(ownerId: string, link: string, chatType: string, isBot = false, peerId?: string) {
  if (chatType === "direct" && !isBot) return;
  const assertScope = scope(ownerId); await account(ownerId);
  const db = await openDatabase();
  try {
    const pinned = await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(["peers", "aliases"]);
      let found = false;
      const alias = tx.objectStore("aliases").get(idFor(ownerId, normalizeLink(link)));
      alias.onsuccess = () => {
        if (!alias.result) return;
        const request = tx.objectStore("peers").get(idFor(ownerId, alias.result.peerId));
        request.onsuccess = () => { found ||= Boolean(request.result); };
      };
      if (peerId) {
        const request = tx.objectStore("peers").get(idFor(ownerId, peerId));
        request.onsuccess = () => { found ||= Boolean(request.result); };
      }
      tx.oncomplete = () => resolve(found); tx.onerror = () => reject(tx.error);
    });
    assertScope();
    if (pinned) throw new KeyTrustError("identity", "Тип защищённого собеседника изменился. Отправка через другой протокол запрещена");
  } finally { db.close(); }
}
export async function readPeerTrust(ownerId: string, peerId: string): Promise<PeerKeyTrust | null> {
  const assertScope = scope(ownerId); await account(ownerId);
  const db = await openDatabase();
  try {
    const result = await new Promise<PeerKeyTrust | null>((resolve, reject) => {
      const request = db.transaction("peers").objectStore("peers").get(idFor(ownerId, peerId));
      request.onsuccess = () => resolve(request.result ?? null); request.onerror = () => reject(request.error);
    });
    assertScope(); return result;
  } finally { db.close(); }
}
export async function directSafetyCode(ownerId: string, ownKey: string, peerId: string, peerKey: string) {
  const [own, peer] = await Promise.all([publicKeyFingerprint(ownKey), publicKeyFingerprint(peerKey)]);
  const entries = [[ownerId, own.fingerprint], [peerId, peer.fingerprint]].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(["eclipse:direct-safety:v1", ...entries])));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}
export async function confirmPeerKey(input: {
  ownerId: string; peerId: string; publicKey: string; expectedTrustedFingerprint: string | null;
  expectedPendingFingerprint?: string | null;
  verification?: { ownPublicKey: string; comparedCode: string }; link?: string;
}) {
  const { ownerId, peerId } = input;
  const assertScope = scope(ownerId);
  const candidate = await publicKeyFingerprint(input.publicKey);
  if (input.verification) {
    const code = await directSafetyCode(ownerId, input.verification.ownPublicKey, peerId, input.publicKey);
    if (input.verification.comparedCode.replace(/\s/g, "").toLowerCase() !== code) throw new Error("Код защиты не совпадает. Ключ не подтверждён");
  }
  const state = await account(ownerId); assertScope();
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["peers", "aliases"], "readwrite");
      const store = tx.objectStore("peers");
      const request = store.get(idFor(ownerId, peerId));
      let failure: unknown;
      request.onsuccess = () => {
        try {
          assertScope();
          const existing = request.result as PeerKeyTrust | undefined;
          const verifiedOriginal = Boolean(input.verification && existing?.fingerprint === candidate.fingerprint && input.expectedPendingFingerprint === existing?.pending?.fingerprint);
          if ((existing?.fingerprint ?? null) !== input.expectedTrustedFingerprint ||
              (existing?.pending && existing.pending.fingerprint !== candidate.fingerprint && !verifiedOriginal) ||
              (existing && !existing.pending && existing.fingerprint !== candidate.fingerprint)) throw new KeyTrustError("changed", "Ключ изменился в другой вкладке. Повторите проверку");
          if (!existing && state.recoveryRequired && !input.verification) throw new KeyTrustError("recovery", "После потери хранилища требуется сравнить код защиты");
          const previousKeys = existing?.fingerprint !== candidate.fingerprint && existing
            ? [...(existing.previousKeys ?? []), { publicKey: existing.publicKey, fingerprint: existing.fingerprint }].filter((item, index, all) => all.findIndex(key => key.fingerprint === item.fingerprint) === index)
            : existing?.previousKeys ?? [];
          if (previousKeys.length > 64) throw new KeyTrustError("storage", "Слишком много изменений ключа. Сначала сохраните историю доверия");
          store.put({ ...candidate, id: idFor(ownerId, peerId), ownerId, peerId, firstSeenAt: existing?.firstSeenAt ?? Date.now(), pending: null, previousKeys,
            verifiedAt: input.verification ? Date.now() : existing?.fingerprint === candidate.fingerprint ? existing.verifiedAt : null } satisfies PeerKeyTrust);
          if (input.link) {
            const link = normalizeLink(input.link);
            // Explicit user confirmation also permits a legitimately reassigned handle.
            tx.objectStore("aliases").put({ id: idFor(ownerId, link), ownerId, peerId, link });
          }
        } catch (error) { failure = error; tx.abort(); }
      };
      tx.oncomplete = () => resolve(); tx.onabort = tx.onerror = () => reject(failure ?? new KeyTrustError("storage", "Не удалось подтвердить ключ"));
    });
    assertScope(); notify(ownerId, peerId);
  } finally { db.close(); }
}

export async function exportPeerTrust(ownerId: string): Promise<TrustSnapshot> {
  const assertScope = scope(ownerId); const state = await account(ownerId);
  const db = await openDatabase();
  try {
    const result = await new Promise<TrustSnapshot>((resolve, reject) => {
      const tx = db.transaction(["peers", "aliases"]);
      const peers = tx.objectStore("peers").getAll(), aliases = tx.objectStore("aliases").getAll();
      tx.oncomplete = () => resolve({ version: 1, ownerId, recoveryRequired: state.recoveryRequired, peers: (peers.result as PeerKeyTrust[]).filter(p => p.ownerId === ownerId), aliases: aliases.result.filter(p => p.ownerId === ownerId).map(({ link, peerId }) => ({ link, peerId })) });
      tx.onerror = () => reject(tx.error);
    });
    assertScope(); return result;
  } finally { db.close(); }
}

/** Only import through a locally authenticated QR transfer, never an unsigned server response. */
export async function importPeerTrust(ownerId: string, snapshot: TrustSnapshot) {
  const assertScope = scope(ownerId);
  if (snapshot.version !== 1 || snapshot.ownerId !== ownerId || !Array.isArray(snapshot.peers) || !Array.isArray(snapshot.aliases)) throw new Error("Перенос доверия принадлежит другому аккаунту");
  const ids = new Set<string>();
  for (const peer of snapshot.peers) {
    if (peer.ownerId !== ownerId || !peer.peerId || ids.has(peer.peerId)) throw new Error("Некорректный перенос доверия");
    ids.add(peer.peerId);
    if ((await publicKeyFingerprint(peer.publicKey)).fingerprint !== peer.fingerprint ||
        (peer.pending && (await publicKeyFingerprint(peer.pending.publicKey)).fingerprint !== peer.pending.fingerprint)) throw new Error("Некорректный отпечаток в переносе доверия");
    if ((peer.previousKeys?.length ?? 0) > 64) throw new Error("Некорректная история ключей");
    for (const previous of peer.previousKeys ?? []) if ((await publicKeyFingerprint(previous.publicKey)).fingerprint !== previous.fingerprint) throw new Error("Некорректная история ключей");
    if (!Number.isFinite(peer.firstSeenAt) || (peer.verifiedAt !== null && !Number.isFinite(peer.verifiedAt))) throw new Error("Некорректное состояние проверки ключа");
  }
  if (snapshot.aliases.some(alias => typeof alias.link !== "string" || !ids.has(alias.peerId))) throw new Error("Некорректные имена в переносе доверия");
  const state = await account(ownerId); assertScope();
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["peers", "accounts", "aliases"], "readwrite");
      let failure: unknown;
      const stop = (error: unknown) => { failure = error; tx.abort(); };
      for (const incoming of snapshot.peers) {
        const store = tx.objectStore("peers"), request = store.get(idFor(ownerId, incoming.peerId));
        request.onsuccess = () => {
          try {
            assertScope(); const existing = request.result as PeerKeyTrust | undefined;
            if (existing && (existing.fingerprint !== incoming.fingerprint || (existing.pending && existing.pending.fingerprint !== incoming.pending?.fingerprint))) throw new KeyTrustError("changed", "Перенос конфликтует с локальным доверенным ключом. Сравните код защиты");
            const previousKeys = [...(existing?.previousKeys ?? []), ...(incoming.previousKeys ?? [])].filter((key, index, all) => all.findIndex(item => item.fingerprint === key.fingerprint) === index);
            if (previousKeys.length > 64) throw new KeyTrustError("storage", "Слишком много изменений ключа в переносе");
            store.put({ ...incoming, previousKeys, id: idFor(ownerId, incoming.peerId), verifiedAt: existing?.verifiedAt ?? incoming.verifiedAt });
          } catch (error) { stop(error); }
        };
      }
      for (const alias of snapshot.aliases) {
        const store = tx.objectStore("aliases"), link = normalizeLink(alias.link), id = idFor(ownerId, link), request = store.get(id);
        request.onsuccess = () => {
          if (request.result && request.result.peerId !== alias.peerId) return stop(new KeyTrustError("identity", "Перенос конфликтует с локальной привязкой имени"));
          store.put({ id, ownerId, link, peerId: alias.peerId });
        };
      }
      tx.objectStore("accounts").put({ ...state, recoveryRequired: snapshot.recoveryRequired === true });
      tx.oncomplete = () => resolve(); tx.onabort = tx.onerror = () => reject(failure ?? new KeyTrustError("storage", "Не удалось восстановить доверенные ключи"));
    });
    assertScope(); notify(ownerId);
  } finally { db.close(); }
}
