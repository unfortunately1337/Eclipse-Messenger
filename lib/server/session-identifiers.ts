import { createHash } from "node:crypto";
import type { EclipseSystemPayload } from "@/lib/eclipse-system";

// A device reference must never be the bearer token used by the HttpOnly cookie.
export function isPublicSessionId(value: string) { return /^device_[a-f0-9]{64}$/.test(value); }
export function publicSessionId(value: string) {
  return isPublicSessionId(value) ? value : `device_${createHash("sha256").update(`eclipse-device-v1:${value}`).digest("hex")}`;
}
export function isOwnLogin(payload: EclipseSystemPayload | null | undefined, sessionId: string | null | undefined) {
  const target = payload?.metadata?.sessionId;
  return Boolean(sessionId && payload?.eventType === "new_login" && target && publicSessionId(target) === publicSessionId(sessionId));
}
export function publicSystemPayload<T>(payload: T): T {
  if (!payload || typeof payload !== "object") return payload;
  const system = payload as unknown as EclipseSystemPayload;
  if (system.eventType !== "new_login" || !system.metadata?.sessionId) return payload;
  return { ...system, metadata: { ...system.metadata, sessionId: publicSessionId(system.metadata.sessionId) } } as T;
}
