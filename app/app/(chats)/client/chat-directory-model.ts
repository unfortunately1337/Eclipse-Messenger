import type { ChatSearchScope, ChatSummary } from "../types";
import { CHAT_ITEM_ESTIMATED_HEIGHT } from "./config";
import { clampVirtualRange } from "./virtualization";

const INITIAL_VIEWPORT_ESTIMATE = 720;

export function chatDirectoryWindow(total: number, viewportHeight: number, scrollTop: number, overscan: number) {
  const visible = Math.ceil((viewportHeight || INITIAL_VIEWPORT_ESTIMATE) / CHAT_ITEM_ESTIMATED_HEIGHT);
  const virtual = total > visible + overscan * 2;
  if (!virtual) return { virtual, start: 0, end: total - 1 };
  // The old scroll offset can briefly outlive a directory shrink or list switch.
  const start = Math.max(0, Math.min(total - visible, Math.floor(scrollTop / CHAT_ITEM_ESTIMATED_HEIGHT)));
  return { virtual, ...clampVirtualRange(total, start, start + visible, overscan) };
}

function isInScope(chat: ChatSummary, scope: ChatSearchScope) {
  return scope === "all" || scope === "chats" ||
    (scope === "users" && chat.chatType === "direct") ||
    (scope === "groups" && chat.chatType === "group") ||
    (scope === "channels" && chat.chatType === "channel");
}

/** Rebuild the ranked list when the available chats or recents change, not per keystroke. */
export function createLocalChatMatcher(
  ordered: ChatSummary[],
  recent: ChatSummary[],
  availabilityKey: (chat: ChatSummary) => string,
  withAvailability: (chat: ChatSummary) => ChatSummary,
  normalizePreview: (value: string) => string,
) {
  const byLink = new Map<string, ChatSummary>(), byPeer = new Map<string, ChatSummary>();
  const matchKey = (chat: ChatSummary, value: string) => `${chat.chatType}\0${value}`;
  if (recent.length) {
    for (const chat of ordered) {
      const link = matchKey(chat, chat.link), peer = matchKey(chat, chat.peerId);
      if (!byLink.has(link)) byLink.set(link, chat);
      if (!byPeer.has(peer)) byPeer.set(peer, chat);
    }
  }
  const seen = new Set<string>();
  const ranked: ChatSummary[] = [];
  function add(chat: ChatSummary) {
    const key = chat.isUnavailable ? `${chat.chatType}:${chat.peerId}` : `${chat.chatType ?? "direct"}:${chat.link}`;
    if (seen.has(key)) return;
    seen.add(key);
    ranked.push(chat);
  }
  for (const item of recent) {
    const match = availabilityKey(item) ? byPeer.get(matchKey(item, item.peerId)) : byLink.get(matchKey(item, item.link));
    add(match ?? withAvailability(item));
  }
  ordered.forEach(add);

  const folded = new WeakMap<ChatSummary, { name: string; link: string; preview?: string; locale?: string }>();
  let narrowable: { query: string; scope: ChatSearchScope; excludeSpecial: boolean; locale: string; matches: ChatSummary[] } | null = null;
  return (query: string, scope: ChatSearchScope, excludeSpecial: boolean, locale: string): ChatSummary[] => {
    const cap = query ? 24 : 50;
    const results: ChatSummary[] = [];
    const source = query && narrowable && query.startsWith(narrowable.query) && scope === narrowable.scope
      && excludeSpecial === narrowable.excludeSpecial && locale === narrowable.locale ? narrowable.matches : ranked;
    for (const chat of source) {
      if (!isInScope(chat, scope) || (excludeSpecial && (chat.chatType === "saved" || chat.chatType === "eclipse"))) continue;
      if (query) {
        let fields = folded.get(chat);
        if (!fields) {
          fields = { name: chat.displayName.toLowerCase(), link: chat.link.toLowerCase() };
          folded.set(chat, fields);
        }
        if (!fields.name.includes(query) && !fields.link.includes(query)) {
          if (fields.locale !== locale) {
            fields.preview = normalizePreview(chat.lastMessage || "").toLowerCase();
            fields.locale = locale;
          }
          if (!fields.preview?.includes(query)) continue;
        }
      }
      results.push(chat);
      if (results.length === cap) {
        // A capped set isn't exhaustive: a narrower query can match a row after the cap.
        narrowable = null;
        return results;
      }
    }
    if (query) narrowable = { query, scope, excludeSpecial, locale, matches: results };
    return results;
  };
}
