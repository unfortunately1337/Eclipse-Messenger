"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import type { ChatSummary, ConversationResponse } from "../types";

export type MessageDraft = { text: string; updatedAt: number; placeholder?: ChatSummary };
export type MessageDrafts = ReadonlyMap<string, MessageDraft>;
export const noDrafts: MessageDrafts = new Map();

export function draftKey(chat: ChatSummary) {
  if (chat.conversationId.startsWith("secret:") || chat.link.startsWith("secret-")) return "secret:" + chat.link;
  if (chat.chatType === "saved") return "saved";
  return (chat.chatType ?? "direct") + ":" + (chat.peerId || chat.conversationId);
}

function target(owner: string, link: string, chats: ChatSummary[], conversation: ConversationResponse | null) {
  const match = chats.find(c => c.link === link);
  if (match) return match;
  const room = conversation?.group ?? conversation?.channel;
  if (room && room.link === link) {
    return {
      chatType: conversation?.group ? "group" : "channel",
      peerId: room.id, link, conversationId: conversation?.conversationId || room.id,
      displayName: room.name, lastMessage: "", lastMessageAt: "", lastMessageMine: false,
    } satisfies ChatSummary;
  }
  const peer = conversation?.peer;
  const saved = link === "saved";
  if (!saved && (!peer || (peer.link !== link && !peer.secondaryLinks?.includes(link)))) return;
  return {
    chatType: saved ? "saved" : "direct",
    peerId: saved ? owner : peer!.id,
    link, conversationId: saved ? "saved:" + owner : conversation?.conversationId ?? "temp:" + peer!.id,
    displayName: saved ? "Избранное" : peer!.contactAlias || peer!.displayName,
    lastMessage: "", lastMessageAt: "", lastMessageMine: false, isTemporary: true,
  } satisfies ChatSummary;
}

export function readDrafts(prefix: string): Map<string, MessageDraft> {
  const entries = new Map<string, MessageDraft>();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const storageKey = localStorage.key(i);
      if (!storageKey?.startsWith(prefix)) continue;
      const key = storageKey.slice(prefix.length);
      try {
        const draft = JSON.parse(localStorage.getItem(storageKey) || "null");
        if (typeof draft?.text !== "string" || !draft.text.trim() || !Number.isFinite(new Date(draft.updatedAt).getTime()) || !Number.isFinite(draft.updatedAt) || key.startsWith("secret:")) continue;
        if (draft.placeholder && (draftKey(draft.placeholder) !== key ||
          typeof draft.placeholder.displayName !== "string" || !draft.placeholder.isTemporary)) continue;
        entries.set(key, draft);
      } catch { /* Ignore a damaged entry independently. */ }
    }
  } catch { /* Storage may be disabled. */ }
  return entries;
}

export function directoryWithDrafts(chats: ChatSummary[], drafts: MessageDrafts) {
  const rows = chats.filter(chat => !(chat.chatType === "saved" && !drafts.has("saved") &&
    !chat.lastMessageCipherText && !chat.systemPayload &&
    (chat.lastMessage === "Добро пожаловать в Eclipse" || (chat.isTemporary && !chat.lastMessage))));
  if (!drafts.size) return rows;
  const known = new Set(rows.map(draftKey));
  const links = new Set(rows.map(chat => chat.link));
  for (const [key, draft] of drafts) {
    const chat = draft.placeholder;
    if (chat && !known.has(key) && !links.has(chat.link)) rows.push(chat);
  }
  return rows;
}

type Buffer = { scope: string; text: string };
export function useMessageDrafts(owner: string | null, link: string | null, chats: ChatSummary[],
  conversation: ConversationResponse | null, editing: boolean) {
  const prefix = owner ? "eclipse:cache:drafts:v1:" + owner + "/" : "";
  const chat = useMemo(() => owner && link ? target(owner, link, chats, conversation) : undefined,
    [owner, link, chats, conversation]);
  const key = chat ? draftKey(chat) : "";
  const scope = prefix + (key || "pending:" + link);
  const [snapshot, setSnapshot] = useState({ prefix: "", entries: noDrafts });
  const drafts = snapshot.prefix === prefix ? snapshot.entries : noDrafts;
  const [buffer, setBuffer] = useState<Buffer | null>(null);
  const active = buffer?.scope === scope ? buffer : null;
  const stored = drafts.get(key)?.text ?? "";
  const messageText = active?.text ?? stored;
  const draftChat = useMemo(() => {
    if (!link) return null;
    for (const { placeholder } of drafts.values()) {
      if (placeholder?.link === link && (!chat || draftKey(placeholder) === key)) return placeholder;
    }
    return null;
  }, [drafts, link, chat, key]);
  const visibleDrafts = useMemo(() => {
    if (!link || !drafts.size) return drafts;
    const visible = new Map(drafts);
    visible.delete(key);
    for (const [id, draft] of visible) {
      if (draft.placeholder?.link === link) visible.delete(id);
    }
    return visible.size ? visible : noDrafts;
  }, [drafts, key, link]);

  const pending = useRef<(() => void) | null>(null);
  const currentScope = useRef(scope);
  const previousEdit = useRef(false);

  useLayoutEffect(() => {
    if (!prefix) {
      setSnapshot({ prefix, entries: noDrafts });
      return;
    }
    setSnapshot({ prefix, entries: readDrafts(prefix) });
    const flush = () => pending.current?.();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
    };
  }, [prefix]);

  useLayoutEffect(() => {
    currentScope.current = scope;
    return () => { pending.current?.(); };
  }, [scope, editing]);

  useLayoutEffect(() => {
    const wasEditing = previousEdit.current;
    previousEdit.current = editing;
    if (buffer && (!active || (wasEditing && !editing))) {
      setBuffer(null);
      return;
    }
    if (!prefix || !active || !key || editing || !chat || stored === active.text) return;
    const text = active.text;
    if (!stored && !text.trim()) return;
    const placeholder = chat.isTemporary && (key === "saved" || key.startsWith("direct:")) ? {
      chatType: chat.chatType, peerId: chat.peerId, link: chat.link, conversationId: chat.conversationId,
      displayName: chat.displayName, lastMessage: "", lastMessageAt: "", lastMessageMine: false, isTemporary: true,
    } : undefined;
    const draft = text.trim() ? { text, updatedAt: Date.now(), placeholder } : null;
    const commit = () => {
      pending.current = null;
      if (!key.startsWith("secret:")) {
        try {
          if (draft) localStorage.setItem(prefix + key, JSON.stringify(draft));
          else localStorage.removeItem(prefix + key);
        } catch { /* Retain the in-memory draft if storage is full. */ }
      }
      setSnapshot(prev => {
        if (prev.prefix !== prefix) return prev;
        const entries = new Map(prev.entries);
        if (draft) entries.set(key, draft);
        else entries.delete(key);
        return { prefix, entries };
      });
    };
    // Publish only when the user leaves this conversation or hides the page.
    pending.current = commit;
    if (!draft) commit();
    return () => {
      if (pending.current === commit) pending.current = null;
    };
  }, [active, buffer, editing, key, prefix, stored, chat]);

  const setMessageText = useCallback((next: SetStateAction<string>) => {
    if (currentScope.current !== scope) return;
    setBuffer(prev => ({ scope, text: typeof next === "function" ? next(prev?.scope === scope ? prev.text : stored) : next }));
  }, [scope, stored]);
  return { messageText, setMessageText, draftChat, drafts: visibleDrafts, typingText: active?.text ?? "" };
}
