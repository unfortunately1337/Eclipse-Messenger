import { redis } from "./redis";
import { triggerRealtimeChannels, userPrivateChannel } from "./realtime";
import { canViewerSeePresence, getPrivacySettings, getPrivacySettingsBatch } from "./privacy-settings";
export const INTERACTION_PRESENCE_SECONDS = 30;
const interactionKey = (observerId: string, subjectId: string) =>
  `presence:interaction:v1:${encodeURIComponent(observerId)}:${encodeURIComponent(subjectId)}`;

// Only a server-authorized send, read or typing action grants visibility.
// Opening the app does not expose activity, even with public privacy settings.
export async function grantInteractionPresence(subjectId: string, observerIds: string[]) {
  const observers = [...new Set(observerIds)].filter(id => id && id !== subjectId);
  if (!observers.length) return;
  const privacy = await getPrivacySettings(subjectId).catch(() => null);
  if (!privacy) return;
  const visibleObservers = observers.filter(id => canViewerSeePresence(id, subjectId, privacy));
  if (!visibleObservers.length) return;
  const expiresAt = String(Date.now() + INTERACTION_PRESENCE_SECONDS * 1000);
  const writes = await Promise.allSettled(visibleObservers.map(id =>
    redis.set(interactionKey(id, subjectId), expiresAt, "EX", INTERACTION_PRESENCE_SECONDS),
  ));
  const channels = visibleObservers.filter((_, i) => writes[i].status === "fulfilled").map(userPrivateChannel);
  if (channels.length) {
    await triggerRealtimeChannels({ channels, name: "presence:update", data: { subjectId } }).catch(() => {});
  }
}

export async function refreshPresence(viewerId: string, userIds: string[]) {
  return (await refreshPresenceSnapshot(viewerId, userIds)).onlineUserIds;
}

export async function refreshPresenceSnapshot(viewerId: string, userIds: string[]) {
  const ids = [...new Set(userIds)];
  const values = ids.length ? await redis.mget(...ids.map(id => interactionKey(viewerId, id))) : [];
  const maxDuration = INTERACTION_PRESENCE_SECONDS * 1000;
  const startedAt = Date.now();
  const candidates = ids.filter((_, index) => {
    const remaining = Number(values[index]) - startedAt;
    return remaining > 0 && remaining <= maxDuration;
  });
  // Recheck stored grants so a settings change also hides a still-live grant.
  const privacyBySubject = await getPrivacySettingsBatch(candidates).catch(() => new Map());
  const now = Date.now();
  const onlineExpiresInMsByUserId: Record<string, number> = {};
  ids.forEach((id, index) => {
    const remaining = Number(values[index]) - now;
    const privacy = privacyBySubject.get(id);
    if (remaining > 0 && remaining <= maxDuration && privacy && canViewerSeePresence(viewerId, id, privacy)) {
      onlineExpiresInMsByUserId[id] = remaining;
    }
  });
  return {
    onlineUserIds: Object.keys(onlineExpiresInMsByUserId), onlineExpiresInMsByUserId,
    lastSeenAtByUserId: {}, hiddenLastSeenUserIds: ids,
  };
}
