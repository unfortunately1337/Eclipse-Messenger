import { afterEach, expect, it, vi } from "vitest";
import { directoryWithDrafts, draftKey, readDrafts } from "./message-drafts";
import type { ChatSummary } from "../types";

afterEach(() => { vi.unstubAllGlobals(); });

const saved: ChatSummary = {
  link: "saved", chatType: "saved", peerId: "me", conversationId: "saved:me",
  lastMessage: "", lastMessageAt: "", lastMessageMine: false, displayName: "Saved", isTemporary: true,
};

it("shows an empty saved chat only with a draft and never duplicates it", () => {
  const drafts = new Map([["saved", { text: "hello", updatedAt: 1, placeholder: saved }]]);
  expect(directoryWithDrafts([], drafts)).toEqual([saved]);
  expect(directoryWithDrafts([saved], drafts)).toEqual([saved]);
  expect(directoryWithDrafts([saved], new Map())).toEqual([]);
});

it("keeps a direct draft through username changes, separate from secret chats", () => {
  const chat = { ...saved, chatType: "direct" as const, conversationId: "1", link: "user" };
  expect(draftKey(chat)).toBe(draftKey({ ...chat, link: "new" }));
  expect(draftKey({ ...chat, conversationId: "secret:1" })).toMatch(/^secret:/);
});

it("reads only valid drafts for the active account", () => {
  const value = JSON.stringify({ text: "hello", updatedAt: 10 });
  const entries = new Map([["a/broken", "{"], ["a/saved", value], ["a/secret:1", value], ["b/direct:2", value]]);
  vi.stubGlobal("localStorage", {
    length: entries.size, key: (i: number) => [...entries.keys()][i], getItem: (key: string) => entries.get(key),
  });
  expect([...readDrafts("a/")]).toEqual([["saved", JSON.parse(value)]]);
});
