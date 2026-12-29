import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/client/http";
import { GIFTS_UPDATED_EVENT } from "@/lib/client/local-updates";

type GiftStatus = { exchanged?: boolean; displayed?: boolean; exchangedMoons?: number | null; greeting?: string | null; upgradedNumber?: number | null; upgradedVariant?: string | null; upgradedAt?: string | null };

// Batch receipts mounted together by the virtualized chat.
const pending = new Map<string, Set<(status: GiftStatus) => void>>();
function flush() {
  const entries = Array.from(pending);
  pending.clear();
  for (let i = 0; i < entries.length; i += 40) {
    const batch = entries.slice(i, i + 40);
    const ids = batch.map(([id]) => id).join(",");
    void apiRequest<Record<string, GiftStatus>>("/api/settings/gifts?statuses=" + encodeURIComponent(ids))
      .then(result => {
        for (const [id, listeners] of batch) {
          if (result[id]) listeners.forEach(fn => fn(result[id]));
        }
      }).catch(() => undefined);
  }
}

export function useGiftStatus(id?: string) {
  const [status, setStatus] = useState<GiftStatus & { id: string }>();
  useEffect(() => {
    if (!id) return;
    const update = (value: GiftStatus) => setStatus(previous => ({ ...(previous?.id === id ? previous : {}), ...value, id }));
    const changed = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail?.giftId !== id) return;
      // A newer change takes precedence over an in-flight batch.
      listeners.delete(update);
      update(detail);
    };
    if (!pending.size) queueMicrotask(flush);
    const listeners = pending.get(id) ?? new Set();
    listeners.add(update);
    pending.set(id, listeners);
    window.addEventListener(GIFTS_UPDATED_EVENT, changed);
    return () => {
      listeners.delete(update);
      window.removeEventListener(GIFTS_UPDATED_EVENT, changed);
    };
  }, [id]);
  return status && status.id === id ? status : null;
}
