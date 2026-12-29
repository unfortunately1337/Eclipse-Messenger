import { HttpError } from "./http";
import { prisma } from "@/lib/server/prisma";
import { redis } from "@/lib/server/redis";

export type PrivacyAudience = "all" | "contacts" | "none";
export type FirstMessagePolicy = "all" | "contacts" | "none";

export type PrivacySettings = {
  onlineVisibility: PrivacyAudience;
  lastSeenVisibility: PrivacyAudience;
  showTyping: boolean;
  showMediaActivity: boolean;
  showReadReceipts: boolean;
  allowUsernameSearch: boolean;
  showInGlobalSearch: boolean;
  allowProfileLink: boolean;
  allowGroupAdd: boolean;
  showNewGifts: boolean;
  firstMessagePolicy: FirstMessagePolicy;
  callPolicy: PrivacyAudience;
  callAllowUserIds: string[];
  callDenyUserIds: string[];
  autoDeleteReadMessages: boolean;
  hideUsername: boolean;
  presenceExceptionUserIds: string[];
  contactUserIds: string[];
};

export type PrivacySettingsInput = Omit<PrivacySettings, "contactUserIds">;

const SETTINGS_PREFIX = "privacy:settings:v2:";
const HIDE_ACTIVITY_STATUS_PREFIX = "privacy:hide-activity:";
const PRESENCE_EXCEPTIONS_PREFIX = "privacy:presence-exceptions:";
const PUBLISHED_MOON_BALANCE_PREFIX = "privacy:show-moon-balance:v1:";

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettingsInput = {
  onlineVisibility: "all",
  lastSeenVisibility: "all",
  showTyping: true,
  showMediaActivity: true,
  showReadReceipts: true,
  allowUsernameSearch: true,
  showInGlobalSearch: true,
  allowProfileLink: true,
  allowGroupAdd: true,
  showNewGifts: true,
  firstMessagePolicy: "all",
  callPolicy: "all",
  callAllowUserIds: [],
  callDenyUserIds: [],
  autoDeleteReadMessages: false,
  hideUsername: false,
  presenceExceptionUserIds: [],
};

function settingsKey(userId: string) {
  return `${SETTINGS_PREFIX}${userId}`;
}

function hideActivityStatusKey(userId: string) {
  return `${HIDE_ACTIVITY_STATUS_PREFIX}${userId}`;
}

function presenceExceptionsKey(userId: string) {
  return `${PRESENCE_EXCEPTIONS_PREFIX}${userId}`;
}

function parseStringArray(value: unknown) {
  return Array.isArray(value)
    ? Array.from(new Set(value.filter((item): item is string => typeof item === "string" && item.length > 0)))
    : [];
}

function parseStoredSettings(raw: string | null): Partial<PrivacySettingsInput> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Partial<PrivacySettingsInput>;
    if (parsed && typeof parsed === "object") {
      // Older settings records can still carry retired inactive-chat preferences.
      delete (parsed as Record<string, unknown>).newChatAutoDeleteDays;
      delete (parsed as Record<string, unknown>).autoHideRevision;
      // Publication consent exists only in its dedicated, explicit opt-in record.
      delete (parsed as Record<string, unknown>).showMoonBalance;
      delete (parsed as Record<string, unknown>).preventMediaSaving;
      delete (parsed as Record<string, unknown>).autoDownloadImages;
      delete (parsed as Record<string, unknown>).autoDownloadVideos;
      delete (parsed as Record<string, unknown>).hideChannelSubscriptions;
      delete (parsed as Record<string, unknown>).hideGroups;
      delete (parsed as Record<string, unknown>).hideCommonGroups;
    }
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function moonBalanceVisibilityKey(userId: string) {
  return `${PUBLISHED_MOON_BALANCE_PREFIX}${userId}`;
}

export async function getMoonBalanceVisibility(userId: string): Promise<boolean> {
  return (await redis.get(moonBalanceVisibilityKey(userId)).catch(() => null)) === "1";
}

export async function setMoonBalanceVisibility(userId: string, shown: boolean): Promise<boolean> {
  await redis.set(moonBalanceVisibilityKey(userId), shown ? "1" : "0");
  return shown;
}

// Call only after the existing profile policy has authorized this response.
export async function getPublishedMoonBalance(
  viewerId: string | null | undefined,
  subjectId: string,
  privacy: Pick<PrivacySettings, "allowProfileLink">,
  profileLink: string,
): Promise<number | null> {
  if (!profileLink || viewerId === subjectId || privacy.allowProfileLink !== true) return null;
  try {
    if (!await getMoonBalanceVisibility(subjectId)) return null;
    const link = { equals: profileLink, mode: "insensitive" as const };
    const subject = await prisma.user.findFirst({
      where: {
        id: subjectId, isBot: false, isSystemAccount: false, moonBalance: { gt: 0 },
        // A public number must not use a stale cached link that no longer points here.
        OR: [{ link }, { link2: link }, { link3: link }, { link4: link }, { link5: link }],
      },
      select: { moonBalance: true },
    });
    const balance = subject?.moonBalance;
    if (typeof balance !== "number" || !Number.isSafeInteger(balance) || balance <= 0) return null;
    // Do not keep a disclosure decision from before an in-flight opt-out.
    const [consent, rawSettings] = await redis.mget(moonBalanceVisibilityKey(subjectId), settingsKey(subjectId));
    if (consent !== "1" || rawSettings === undefined) return null;
    if (rawSettings !== null) {
      const current = JSON.parse(rawSettings) as unknown;
      if (!current || typeof current !== "object" || Array.isArray(current)) return null;
      if ("allowProfileLink" in current && current.allowProfileLink !== true) return null;
    }
    return balance;
  } catch {
    return null;
  }
}

export function profileCacheKey(userId: string) {
  return `profile:preview:v2:${userId}`;
}

export async function showNewGiftsInProfile(userId: string): Promise<boolean> {
  const stored = parseStoredSettings(await redis.get(settingsKey(userId)));
  return stored.showNewGifts ?? DEFAULT_PRIVACY_SETTINGS.showNewGifts;
}

export async function getPrivacySettings(userId: string): Promise<PrivacySettings> {
  const [user, rawSettings, rawHideActivityStatus, rawPresenceExceptions, contacts] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { presenceVisibility: true },
    }),
    redis.get(settingsKey(userId)),
    redis.get(hideActivityStatusKey(userId)),
    redis.get(presenceExceptionsKey(userId)),
    prisma.contact.findMany({
      where: { ownerId: userId },
      select: { peerId: true },
    }),
  ]);
  const stored = parseStoredSettings(rawSettings);
  let legacyExceptions: string[] = [];
  try {
    legacyExceptions = parseStringArray(rawPresenceExceptions ? JSON.parse(rawPresenceExceptions) : []);
  } catch {
    legacyExceptions = [];
  }
  const legacyOnlineVisibility: PrivacyAudience = user?.presenceVisibility === "none" ? "none" : "all";
  const legacyHideActivity = rawHideActivityStatus === "1";

  return {
    ...DEFAULT_PRIVACY_SETTINGS,
    ...stored,
    onlineVisibility: stored.onlineVisibility ?? legacyOnlineVisibility,
    lastSeenVisibility: stored.lastSeenVisibility ?? (legacyHideActivity ? "none" : legacyOnlineVisibility),
    showTyping: stored.showTyping ?? !legacyHideActivity,
    showMediaActivity: stored.showMediaActivity ?? !legacyHideActivity,
    presenceExceptionUserIds: parseStringArray(stored.presenceExceptionUserIds ?? legacyExceptions),
    contactUserIds: contacts.map((contact) => contact.peerId),
    callAllowUserIds: parseStringArray(stored.callAllowUserIds),
    callDenyUserIds: parseStringArray(stored.callDenyUserIds),
  };
}

export async function getPrivacySettingsBatch(userIds: string[]): Promise<Map<string, PrivacySettings>> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return new Map();

  const [users, contacts, rawValues] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, presenceVisibility: true },
    }),
    prisma.contact.findMany({
      where: { ownerId: { in: uniqueIds } },
      select: { ownerId: true, peerId: true },
    }),
    redis.mget(
      ...uniqueIds.map(settingsKey),
      ...uniqueIds.map(hideActivityStatusKey),
      ...uniqueIds.map(presenceExceptionsKey),
    ).catch(() => { throw new HttpError(503, "Настройки приватности временно недоступны"); }),
  ]);
  const rawSettingsList = rawValues.slice(0, uniqueIds.length);
  const rawHideActivityList = rawValues.slice(uniqueIds.length, uniqueIds.length * 2);
  const rawExceptionsList = rawValues.slice(uniqueIds.length * 2);
  const userMap = new Map(users.map((u) => [u.id, u]));
  const contactsByOwner = new Map<string, string[]>();
  for (const c of contacts) {
    const list = contactsByOwner.get(c.ownerId) ?? [];
    list.push(c.peerId);
    contactsByOwner.set(c.ownerId, list);
  }

  const result = new Map<string, PrivacySettings>();
  uniqueIds.forEach((userId, idx) => {
    const user = userMap.get(userId);
    const rawSettings = rawSettingsList[idx] ?? null;
    const rawHideActivityStatus = rawHideActivityList[idx] ?? null;
    const rawPresenceExceptions = rawExceptionsList[idx] ?? null;
    const stored = parseStoredSettings(rawSettings);
    let legacyExceptions: string[] = [];
    try {
      legacyExceptions = parseStringArray(rawPresenceExceptions ? JSON.parse(rawPresenceExceptions) : []);
    } catch {
      legacyExceptions = [];
    }
    const legacyOnlineVisibility: PrivacyAudience = user?.presenceVisibility === "none" ? "none" : "all";
    const legacyHideActivity = rawHideActivityStatus === "1";

    result.set(userId, {
      ...DEFAULT_PRIVACY_SETTINGS,
      ...stored,
      onlineVisibility: stored.onlineVisibility ?? legacyOnlineVisibility,
      lastSeenVisibility: stored.lastSeenVisibility ?? (legacyHideActivity ? "none" : legacyOnlineVisibility),
      showTyping: stored.showTyping ?? !legacyHideActivity,
      showMediaActivity: stored.showMediaActivity ?? !legacyHideActivity,
      presenceExceptionUserIds: parseStringArray(stored.presenceExceptionUserIds ?? legacyExceptions),
      contactUserIds: contactsByOwner.get(userId) ?? [],
      callAllowUserIds: parseStringArray(stored.callAllowUserIds),
      callDenyUserIds: parseStringArray(stored.callDenyUserIds),
    });
  });

  return result;
}

export async function savePrivacySettings(userId: string, settings: PrivacySettingsInput) {
  const normalized: PrivacySettingsInput = {
    ...DEFAULT_PRIVACY_SETTINGS,
    ...settings,
    presenceExceptionUserIds: parseStringArray(settings.presenceExceptionUserIds),
    callAllowUserIds: parseStringArray(settings.callAllowUserIds),
    callDenyUserIds: parseStringArray(settings.callDenyUserIds),
  };
  const [updated] = await Promise.all([
    prisma.user.update({
      where: { id: userId },
      data: { presenceVisibility: normalized.onlineVisibility === "none" ? "none" : "all" },
      select: { id: true },
    }),
    redis.set(settingsKey(userId), JSON.stringify(normalized)),
    redis.set(hideActivityStatusKey(userId), normalized.showTyping || normalized.showMediaActivity ? "0" : "1"),
    redis.set(presenceExceptionsKey(userId), JSON.stringify(normalized.presenceExceptionUserIds)),
  ]);
  return { id: updated.id, ...normalized };
}

function canViewerSeeAudience(
  viewerUserId: string | null | undefined,
  subjectUserId: string,
  audience: PrivacyAudience,
  settings: Pick<PrivacySettings, "presenceExceptionUserIds" | "contactUserIds">,
) {
  if (viewerUserId === subjectUserId) return true;
  const isException = Boolean(viewerUserId && settings.presenceExceptionUserIds.includes(viewerUserId));
  if (audience === "none") return isException;
  if (!viewerUserId) return audience === "all";
  const allowed = audience === "all" || settings.contactUserIds.includes(viewerUserId);
  return isException ? !allowed : allowed;
}

export function canViewerSeePresence(
  viewerUserId: string | null | undefined,
  subjectUserId: string,
  settings: PrivacySettings,
) {
  return canViewerSeeAudience(viewerUserId, subjectUserId, settings.onlineVisibility, settings);
}

export function canViewerSeeLastSeen(
  viewerUserId: string | null | undefined,
  subjectUserId: string,
  settings: PrivacySettings,
) {
  return canViewerSeeAudience(viewerUserId, subjectUserId, settings.lastSeenVisibility, settings);
}

export function canViewerSeeTypingStatus(viewerUserId: string | null | undefined, subjectUserId: string, settings: PrivacySettings) {
  return viewerUserId === subjectUserId || settings.showTyping;
}

export function canViewerSeeMediaActivityStatus(viewerUserId: string | null | undefined, subjectUserId: string, settings: PrivacySettings) {
  return viewerUserId === subjectUserId || settings.showMediaActivity;
}

export function canUserFindByUsername(settings: PrivacySettings) {
  return settings.allowUsernameSearch && settings.showInGlobalSearch;
}

export function shouldHideUsername(viewerUserId: string | null | undefined, subjectUserId: string, settings: PrivacySettings) {
  return viewerUserId !== subjectUserId && settings.hideUsername;
}

export function getPrivacyDisplayName(
  viewerUserId: string | null | undefined,
  subjectUserId: string,
  realDisplayName: string,
  settings: PrivacySettings,
) {
  return realDisplayName;
}

export function canUserStartConversation(senderUserId: string, recipientUserId: string, settings: PrivacySettings) {
  if (senderUserId === recipientUserId) return true;
  if (settings.firstMessagePolicy === "all") return true;
  if (settings.firstMessagePolicy === "none") return false;
  return settings.contactUserIds.includes(senderUserId);
}

// Compatibility for older callers while activity routes are migrated separately.
export function canViewerSeeActivityStatus(viewerUserId: string | null | undefined, subjectUserId: string, settings: PrivacySettings) {
  return canViewerSeeTypingStatus(viewerUserId, subjectUserId, settings);
}

export function canUserCall(senderId: string, recipientId: string, settings: PrivacySettings) {
  if (senderId === recipientId) return false;
  if (settings.callDenyUserIds.includes(senderId)) return false;
  if (settings.callPolicy === "none") return settings.callAllowUserIds.includes(senderId);
  return settings.callPolicy === "all" || (settings.callPolicy === "contacts" && settings.contactUserIds.includes(senderId));
}
