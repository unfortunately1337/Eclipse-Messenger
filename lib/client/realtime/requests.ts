"use client";
import { apiRequest } from "@/lib/client/http";
import { currentRealtime, RealtimeTransportError } from "./connection";

const CALL_SIGNAL_TIMEOUT_MS = 3_500;

/** REST is a recovery path only. Commands keep the same server permission guards. */
export async function realtimeRequest<T>(operation: string, input: unknown, fallback: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const connection = currentRealtime();
  if (signal?.aborted) throw signal.reason;
  if (connection?.state === "connected") {
    // Both transports share the signalling inbox and deduplicate sends by message ID.
    const canRetry = operation === "call-signal-read" || operation === "call-signal-send";
    try {
      return await connection.request<T>(operation, input, signal, canRetry ? CALL_SIGNAL_TIMEOUT_MS : undefined);
    } catch (error) {
      if (!canRetry || !(error instanceof RealtimeTransportError) || signal?.aborted) throw error;
    }
  }
  return fallback();
}

export function realtimeApiRequest<T>(url: string, options?: Parameters<typeof apiRequest>[1]): Promise<T> {
  const kind = /^\/api\/realtime\/(typing|recording|sending|presence|notification-state)$/.exec(url)?.[1];
  if (kind && options?.method === "POST" && typeof options.body === "string") {
    return realtimeRequest<T>(kind, JSON.parse(options.body), () => apiRequest<T>(url, options), options.signal ?? undefined);
  }
  return apiRequest<T>(url, options);
}
