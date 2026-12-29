import type { SettingsPrivacyUser } from "../../types";

export type PrivacyAcquaintance = SettingsPrivacyUser & { alias?: string | null };
export type PrivacyExceptionCandidate = SettingsPrivacyUser & { originalName: string };

export function privacyExceptionCandidates(contacts: readonly PrivacyAcquaintance[], viewerId: string) {
  const people = new Map<string, PrivacyExceptionCandidate>();
  for (const contact of contacts) {
    if (!contact.id || contact.id === viewerId || people.has(contact.id)) continue;
    const link = contact.link.trim().replace(/^@+/, "");
    const originalName = contact.displayName.trim();
    people.set(contact.id, {
      id: contact.id,
      displayName: contact.alias?.trim() || originalName || link,
      originalName,
      link,
      avatarUrl: contact.avatarUrl ?? null,
    });
  }
  return [...people.values()];
}

const normalize = (text: string) => text.normalize("NFKC").trim().toLowerCase();

export function matchingPrivacyExceptionCandidates(
  candidates: readonly PrivacyExceptionCandidate[],
  selectedIds: readonly string[],
  query: string,
) {
  const selected = new Set(selectedIds);
  const input = normalize(query);
  const handleOnly = input.startsWith("@");
  const needle = input.replace(/^@+/, "").trim();
  return candidates.filter(candidate => {
    if (selected.has(candidate.id)) return false;
    if (!needle) return true;
    return normalize(candidate.link).includes(needle) || (!handleOnly && (
      normalize(candidate.displayName).includes(needle) || normalize(candidate.originalName).includes(needle)
    ));
  });
}

/** Old saved exceptions may no longer be chat peers. Keep them removable,
 * but display a handle only when the current authorized picker confirms it. */
export function visibleSavedPrivacyExceptions(
  saved: readonly SettingsPrivacyUser[],
  candidates: readonly PrivacyExceptionCandidate[],
  viewerId?: string,
) {
  const eligible = new Map(candidates.map(user => [user.id, user]));
  const people = new Map<string, SettingsPrivacyUser>();
  for (const user of saved) {
    if (!user.id || user.id === viewerId || people.has(user.id)) continue;
    const candidate = eligible.get(user.id);
    people.set(user.id, {
      id: user.id,
      displayName: candidate?.displayName || user.displayName,
      link: candidate?.link ?? "",
      avatarUrl: candidate?.avatarUrl ?? user.avatarUrl,
    });
  }
  return [...people.values()];
}
