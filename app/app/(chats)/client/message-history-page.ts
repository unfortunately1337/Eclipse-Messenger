"use client";

import { apiRequest } from "@/lib/client/http";
import { compareMessagesByTime } from "../chat-message-state";
import type { ConversationResponse, DecryptedMessage } from "../types";
import { HISTORY_PAGE_SIZE_DESKTOP, HISTORY_PAGE_SIZE_MOBILE } from "./config";

// Each mounted conversation owns one flight. Different callers (scroll, search,
// opening at a saved position) await the same work, not the next React render.
export function createHistoryPageFlight() {
  let active: { controller: AbortController; promise: Promise<void> } | undefined;
  let nextBefore: string | undefined;
  let visibleBoundary: string | undefined;
  let retryAfter = 0;
  let exhausted = false;
  return {
    before(visibleOldest: string) {
      // Revalidation may replace the loaded window with recent rows. Don't
      // skip older history or stay exhausted for that newly exposed boundary.
      if (visibleBoundary && visibleOldest > visibleBoundary) {
        nextBefore = undefined;
        exhausted = false;
        retryAfter = 0;
      }
      visibleBoundary = visibleOldest;
      return nextBefore && nextBefore < visibleOldest ? nextBefore : visibleOldest;
    },
    advance(before: string, page: ConversationResponse) {
      exhausted = !page.hasMoreBefore;
      const older = page.messages.reduce<string | undefined>((oldest, row) =>
        row.createdAt < before && (!oldest || row.createdAt < oldest) ? row.createdAt : oldest, undefined);
      if (older) nextBefore = older;
      else if (page.hasMoreBefore) retryAfter = Date.now() + 1200;
    },
    run(task: (signal: AbortSignal) => Promise<void>): Promise<void> {
      if (active) return active.promise;
      if (exhausted || Date.now() < retryAfter) return Promise.resolve();
      const controller = new AbortController();
      const promise = Promise.resolve().then(async () => {
        if (!controller.signal.aborted) await task(controller.signal);
      }).finally(() => {
        if (active?.controller === controller) active = undefined;
      });
      active = { controller, promise };
      return promise;
    },
    abort() {
      active?.controller.abort();
      active = undefined;
    },
  };
}

export function requestHistoryPage(link: string, chatType: NonNullable<ConversationResponse["chatType"]>, before: string, isDesktop: boolean, signal: AbortSignal) {
  const query = new URLSearchParams({ limit: String(isDesktop ? HISTORY_PAGE_SIZE_DESKTOP : HISTORY_PAGE_SIZE_MOBILE), before, chatType });
  return apiRequest<ConversationResponse>(`/api/chats/${encodeURIComponent(link)}?${query}`, { method: "GET", cache: "no-store", signal });
}

export function uniqueHistoryMessages(previous: DecryptedMessage[], older: DecryptedMessage[], isDeleted: (id: string) => boolean) {
  const ids = new Set(previous.map(message => message.id));
  return older.filter(message => {
    if (ids.has(message.id) || isDeleted(message.id)) return false;
    ids.add(message.id);
    return true;
  });
}

export function prependHistoryMessages(previous: DecryptedMessage[], older: DecryptedMessage[], sanitize: (items: DecryptedMessage[]) => DecryptedMessage[], isDeleted: (id: string) => boolean) {
  const current = sanitize(previous);
  const newRows = uniqueHistoryMessages(current, sanitize(older), isDeleted);
  if (!newRows.length) return current;
  // History is normally strictly before the first loaded row. Preserve
  // time+ID sorting if a server result or a concurrent update overlaps.
  return newRows.every(message => !current[0] || compareMessagesByTime(message, current[0]) < 0)
    ? [...newRows.sort(compareMessagesByTime), ...current]
    : [...newRows, ...current].sort(compareMessagesByTime);
}
