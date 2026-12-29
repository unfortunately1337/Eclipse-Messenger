"use client";
import Dexie, { type Table } from "dexie";
import type { DecryptedMessage } from "@/app/app/(chats)/types";

type FailedRow = { wire?: string; key: string; account: string; target: string; messageId: string; message: DecryptedMessage };
class FailedMessages extends Dexie {
  messages!: Table<FailedRow, string>;
  constructor() { super("EclipseFailedOutgoing"); this.version(1).stores({ messages: "key, account, messageId, [account+target]" }); }
}
const storage = new FailedMessages();
const outgoing = new Map<string, DecryptedMessage>();
const failed = new Map<string, FailedRow>();
// An IndexedDB snapshot must not overwrite edits made while it was being read.
const reading = new Set<Set<string>>();
const unsynced = new Set<string>();
const warming = new Map<string, Promise<void>>();
let generation = 0;
const writes = new Map<string, Promise<unknown>>();
let clearing: Promise<unknown> = Promise.resolve();
function writeInOrder(id: string, action: () => Promise<unknown>) {
  const requestedGeneration = generation;
  for (const changes of reading) changes.add(id);
  const pending = Promise.all([clearing, writes.get(id)]).then(action).then(
    () => { if (requestedGeneration === generation) unsynced.delete(id); },
    () => { if (requestedGeneration === generation) unsynced.add(id); },
  );
  writes.set(id, pending);
  void pending.finally(() => { if (writes.get(id) === pending) writes.delete(id); });
  return pending;
}
export function rememberOutgoingMessage(message: DecryptedMessage) { outgoing.set(message.id, message); }
export function peekOutgoingMessage(id: string) { return outgoing.get(id); }
export function forgetOutgoingMessage(id: string) { outgoing.delete(id); }
const key = (account: string, target: string, id: string) => JSON.stringify([account, target, id]);
export async function saveFailedMessage(account: string, target: string, message: DecryptedMessage, wire?: string) {
  if (target.startsWith("direct:secret-")) return; // Secret chats remain bound to the current device/session.
  const row = { wire, key: key(account, target, message.id), account, target, messageId: message.id, message };
  failed.set(row.key, row);
  rememberOutgoingMessage(message);
  await writeInOrder(message.id, () => storage.messages.put(row));
}
export function peekFailedMessages(account: string, target: string): DecryptedMessage[] {
  if (target.startsWith("direct:secret-")) return [];
  return [...failed.values()].filter(row => row.account === account && row.target === target).map(row => row.message);
}
async function syncAccount(account: string) {
  const requestedGeneration = generation;
  const changed = new Set(writes.keys());
  reading.add(changed);
  try {
    await clearing;
    const rows = await storage.messages.where("account").equals(account).toArray();
    if (generation !== requestedGeneration) return;
    const keepLocal = (id: string) => changed.has(id) || unsynced.has(id);
    const stored = new Set(rows.map(row => row.key));
    for (const [id, row] of failed) {
      if (row.account !== account || stored.has(id) || keepLocal(row.messageId)) continue;
      failed.delete(id);
      if (outgoing.get(row.messageId) === row.message) outgoing.delete(row.messageId);
    }
    for (const row of rows) {
      if (keepLocal(row.messageId) || row.target.startsWith("direct:secret-")) continue;
      const current = outgoing.get(row.messageId);
      // Do not overwrite an in-progress manual retry.
      if (!current || current === failed.get(row.key)?.message) rememberOutgoingMessage(row.message);
      failed.set(row.key, row);
    }
  } finally {
    reading.delete(changed);
  }
}
export function warmFailedMessages(account: string): Promise<void> {
  const existing = warming.get(account);
  if (existing) return existing;
  const pending = syncAccount(account).catch(() => { if (warming.get(account) === pending) warming.delete(account); });
  warming.set(account, pending);
  return pending;
}
export async function readFailedMessages(account: string, target: string): Promise<DecryptedMessage[]> {
  if (target.startsWith("direct:secret-")) return [];
  await warmFailedMessages(account);
  return peekFailedMessages(account, target);
}
export async function removeFailedMessage(messageId: string) {
  outgoing.delete(messageId);
  for (const [id, row] of failed) if (row.messageId === messageId) failed.delete(id);
  await writeInOrder(messageId, () => storage.messages.where("messageId").equals(messageId).delete());
}
export async function clearFailedMessages() {
  outgoing.clear();
  failed.clear();
  unsynced.clear();
  warming.clear();
  generation++;
  clearing = Promise.all([clearing, ...writes.values()]).then(() => storage.messages.clear()).catch(() => {});
  await clearing;
}

export async function queuedMessages(account: string) {
  // The preceding owner of the Web Lock may have added or delivered rows.
  // Retain the local queue if storage is unavailable in this browser.
  await syncAccount(account).catch(() => {});
  return [...failed.values()].filter(row => row.account === account && row.wire)
    .sort((a,b) => a.message.createdAt.localeCompare(b.message.createdAt));
}

export function isQueuedMessage(account: string, target: string, messageId: string) {
  return Boolean(failed.get(key(account, target, messageId))?.wire);
}

export function forgetRemovedEntries(account: string, target: string, ids: readonly string[]) {
  // Another tab has already committed the deletion. Drop only the matching
  // in-memory entries; a second delete transaction is unnecessary.
  for (const id of ids) {
    for (const changes of reading) changes.add(id);
    if (failed.delete(key(account, target, id))) outgoing.delete(id);
  }
}

export async function removeFailedConversation(account: string, target: string) {
  const discard = () => Promise.all(peekFailedMessages(account, target).map(row => removeFailedMessage(row.id)));
  const requestedGeneration = generation;
  await discard();
  await warmFailedMessages(account);
  if (requestedGeneration === generation) await discard();
}
