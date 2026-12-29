import { expect, it, vi } from "vitest";
import type { ChatSearchScope, ChatSummary } from "../types";
import { chatDirectoryWindow, createLocalChatMatcher } from "./chat-directory-model";

const row = (link: string, patch: Partial<ChatSummary> = {}): ChatSummary => ({
  chatType: "direct", link, peerId: link, conversationId: link, displayName: "name " + link,
  lastMessage: "test preview", lastMessageMine: false, lastMessageAt: "2026-03-01T10:00:00Z", ...patch,
});
const availabilityKey = (chat: ChatSummary) => chat.chatType === "group" || chat.chatType === "channel" || chat.isBot ? chat.peerId : "";
const identity = (chat: ChatSummary) => chat;

function previousMatcher(ordered: ChatSummary[], recent: ChatSummary[], query: string, scope: ChatSearchScope, excludeSpecial: boolean) {
  const seen = new Set<string>();
  const merged = [...recent.map(item => ordered.find(chat => chat.chatType === item.chatType &&
    (availabilityKey(item) ? chat.peerId === item.peerId : chat.link === item.link)) ?? item), ...ordered];
  return merged.filter(chat => {
    const key = chat.isUnavailable ? `${chat.chatType}:${chat.peerId}` : `${chat.chatType ?? "direct"}:${chat.link}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return scope === "all" || scope === "chats" || (scope === "users" && chat.chatType === "direct") ||
      (scope === "groups" && chat.chatType === "group") || (scope === "channels" && chat.chatType === "channel");
  }).filter(chat => !excludeSpecial || (chat.chatType !== "saved" && chat.chatType !== "eclipse"))
    .filter(chat => !query || [chat.displayName, chat.link, chat.lastMessage].some(text => (text ?? "").toLowerCase().includes(query)))
    .slice(0, query ? 24 : 50);
}

it("preserves scoped ranks, merged recents, unavailable aliases, saved suppression, and field matches", () => {
  const group = row("new-group", { chatType: "group", peerId: "group-x", isUnavailable: true });
  const bot = row("new-bot", { peerId: "bot-x", isBot: true });
  const special = row("saved", { chatType: "saved" });
  const ordered = [group, bot, special, row("eclipse", { chatType: "eclipse" }),
    ...Array.from({ length: 60 }, (_, i) => row(String(i), { chatType: i % 3 === 0 ? "group" : i % 3 === 1 ? "channel" : "direct" }))];
  const recent = [row("old-group", { ...group, link: "old-group" }), row("old-bot", { ...bot, link: "old-bot" }), row("unique", { lastMessage: "Still matches" }), special];
  const match = createLocalChatMatcher(ordered, recent, availabilityKey, identity, value => value);
  for (const scope of ["all", "chats", "users", "groups", "channels"] as const) {
    for (const q of ["", "name", "name 3", "name 32", "bots", "bot", "still", "group", "test preview", "test preview z"]) {
      for (const exclude of [false, Boolean(q)]) {
        expect(match(q, scope, exclude, "en")).toEqual(previousMatcher(ordered, recent, q, scope, exclude));
      }
    }
  }
});

it("doesn't narrow against an incomplete top 24 and only normalizes previews that need it", () => {
  const normalize = vi.fn((value: string) => value);
  const ordered = Array.from({ length: 100 }, (_, i) => row("name-" + i));
  const match = createLocalChatMatcher(ordered, [], availabilityKey, identity, normalize);
  expect(match("name", "all", false, "en")).toHaveLength(24);
  expect(normalize).not.toHaveBeenCalled();
  expect(match("name-99", "all", false, "en")).toEqual([ordered[99]]);
  expect(match("name-99zz", "all", false, "en")).toEqual([]);
  const calls = normalize.mock.calls.length;
  expect(match("name-99zzz", "all", false, "en")).toEqual([]);
  expect(normalize).toHaveBeenCalledTimes(calls);
});

it("uses separate sources for different accounts and reevaluates localized previews", () => {
  let word = "photograph";
  const old = createLocalChatMatcher([row("first")], [], availabilityKey, identity, () => word);
  const fresh = createLocalChatMatcher([row("second")], [], availabilityKey, identity, () => word);
  expect(old("photo", "all", false, "en").map(chat => chat.link)).toEqual(["first"]);
  expect(fresh("photo", "all", false, "en").map(chat => chat.link)).toEqual(["second"]);
  word = "foto";
  expect(old("photo", "all", false, "de")).toEqual([]);
  expect(old("foto", "all", false, "de").map(chat => chat.link)).toEqual(["first"]);
});

it("caps cold cached directory rows and keeps a valid window after a shrink", () => {
  const cold = chatDirectoryWindow(1200, 0, 0, 12);
  expect(cold.virtual).toBe(true);
  expect(cold.start).toBe(0);
  expect(cold.end + 1).toBeLessThan(35);
  expect(chatDirectoryWindow(5, 0, 0, 8)).toEqual({ virtual: false, start: 0, end: 4 });
  const shortened = chatDirectoryWindow(70, 600, 900_000, 12);
  expect(shortened.end).toBe(69);
  expect(shortened.start).toBeLessThan(shortened.end);
});
