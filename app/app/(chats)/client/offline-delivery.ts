import { apiRequest } from "@/lib/client/http";
import { ApiRequestError } from "@/lib/client/api-error";
import { assertMessageCooldown, messageRateLimit, rememberMessageCooldown } from "@/lib/client/message-send-limit";
import { isQueuedMessage, queuedMessages, removeFailedMessage, saveFailedMessage } from "@/lib/client/failed-message-store";
import { acknowledgeV3Outgoing } from "@/lib/client/e2ee-v3-runtime";

export const queueEvent = "eclipse:delivery-queued";
export function temporaryFailure(error: unknown) {
  if (error instanceof ApiRequestError) return error.status >= 500 || error.status === 408;
  return error instanceof TypeError || (error instanceof Error && /Нестабильное соединение|Failed to fetch|NetworkError|timeout/i.test(error.message));
}

export function startDelivery(account: string, active: () => boolean, refresh: (link?: string) => void, failure: () => void) {
  const controller = new AbortController();
  const { signal } = controller;
  let running = false, again = false, delay = 1500;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const valid = () => !signal.aborted && active();

  function retry(earliest = Infinity, network = true) {
    if (!valid()) return;
    clearTimeout(timer);
    const wait = network ? Math.min(earliest, Date.now() + delay) : earliest;
    if (Number.isFinite(wait)) timer = setTimeout(run, Math.max(0, wait - Date.now()));
    delay = network ? Math.min(delay * 2, 60_000) : 1500;
  }

  async function drain() {
    if (!valid() || !navigator.onLine) return;
    const blocked = new Set<string>();
    const changed = new Set<string>();
    let earliest = Infinity, networkFailure = false, deliveryFailed = false;
    try {
      for (const row of await queuedMessages(account)) {
        if (!valid() || !navigator.onLine) return;
        const queued = () => isQueuedMessage(account, row.target, row.messageId);
        if (!row.wire || blocked.has(row.target) || !queued()) continue;
        const split = row.target.indexOf(":");
        const type = row.target.slice(0, split), link = row.target.slice(split + 1);
        if (!["saved", "direct", "group", "channel"].includes(type) || !link || link.startsWith("secret-")) continue;
        try {
          assertMessageCooldown(account, row.target);
          const payload = JSON.parse(row.wire);
          if (!payload?.cipherText || payload.clientMessageId !== row.messageId) throw Error("Invalid queue entry");
          const response = await apiRequest<{ message: { senderId: string; id: string } }>(
            "/api/chats/" + encodeURIComponent(link) + "?chatType=" + type,
            { method: "POST", body: row.wire, headers: { "x-eclipse-queue-owner": account }, signal },
          );
          if (!valid()) return;
          if (response?.message?.senderId !== account || !response.message.id) throw Error("Unconfirmed delivery");
          await acknowledgeV3Outgoing(payload.cipherText).catch(() => {});
          if (!valid()) return;
          await removeFailedMessage(row.messageId);
        } catch (error) {
          if (!valid()) return;
          if (!queued()) continue;
          if (error instanceof ApiRequestError && error.status === 401) return;
          const limit = messageRateLimit(error);
          if (limit) {
            rememberMessageCooldown(account, row.target, limit);
            if (limit.scope === "account") {
              retry(limit.retryAt, false);
              return;
            }
            earliest = Math.min(earliest, limit.retryAt);
            blocked.add(row.target);
            continue;
          }
          if (temporaryFailure(error) || error instanceof ApiRequestError && error.status === 429) {
            networkFailure = true;
            blocked.add(row.target);
            if (error instanceof TypeError || error instanceof ApiRequestError && error.status === 429) break;
            continue;
          }
          await saveFailedMessage(account, row.target, { ...row.message, pending: false, sendFailure: { kind: "delivery", retryAt: 0 } });
          deliveryFailed = true;
        }
        changed.add(link);
      }
      retry(earliest, networkFailure);
    } finally {
      // A render or refresh error must never restore an already accepted message.
      if (valid()) {
        for (const link of changed) refresh(link);
        if (deliveryFailed) failure();
      }
    }
  }

  function run() {
    if (!valid() || !navigator.onLine) return;
    if (running) { again = true; return; }
    running = true;
    clearTimeout(timer);
    const task = navigator.locks
      ? navigator.locks.request("eclipse-outgoing:" + account, { signal }, drain)
      : drain();
    void task.catch(() => retry()).finally(() => {
      running = false;
      if (again) { again = false; run(); }
    });
  }
  function reconnect() { if (valid()) { refresh(); run(); } }
  function stop() {
    controller.abort();
    clearTimeout(timer);
    window.removeEventListener(queueEvent, run);
    window.removeEventListener("online", reconnect);
    window.removeEventListener("eclipse:caches-cleared", stop);
  }
  window.addEventListener(queueEvent, run);
  window.addEventListener("online", reconnect);
  window.addEventListener("eclipse:caches-cleared", stop);
  run();
  return stop;
}
