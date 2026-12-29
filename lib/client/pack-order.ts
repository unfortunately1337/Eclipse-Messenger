import type { ImportedPack, PackKind } from "@/lib/imported-packs";
import type { PackUsage } from "./pack-usage";

type Entry = { installedAt: string; boost: number };
export type PackOrder = Record<PackKind, Record<string, Entry>>;
export const emptyPackOrder = (): PackOrder => ({ emoji: {}, sticker: {} });

export function parsePackOrder(raw: string | null): PackOrder {
  const result = emptyPackOrder();
  try {
    const data = JSON.parse(raw ?? "null");
    for (const kind of ["emoji", "sticker"] as const) {
      if (!data?.[kind] || typeof data[kind] !== "object" || Array.isArray(data[kind])) continue;
      for (const [id, value] of Object.entries(data[kind]).slice(-200)) {
        const entry = value as Partial<Entry> | null;
        if (/^pack-[a-f0-9]{24}$/.test(id) && entry && typeof entry.installedAt === "string" && entry.installedAt.length <= 64 &&
          typeof entry.boost === "number" && Number.isSafeInteger(entry.boost) && entry.boost >= 0) {
          result[kind][id] = { installedAt: entry.installedAt, boost: entry.boost };
        }
      }
    }
  } catch { /* Ignore malformed or unavailable storage. */ }
  return result;
}

const stamp = (pack: ImportedPack) => pack.installedAt ?? "";
const date = (pack: ImportedPack) => Date.parse(pack.installedAt ?? "") || 0;
export function packOrderScore(id: string, kind: PackKind, usage: PackUsage, order: PackOrder) {
  return (usage[kind][id] ?? 0) + (order[kind][id]?.boost ?? 0);
}

/** A new installation starts two selections ahead of the current leader.
 * Real usage counts remain untouched, so frequently used packs can overtake it.
 * Installation stamps prevent refreshes/pack updates from promoting it again. */
export function reconcilePackOrder(previous: PackOrder, packs: ImportedPack[], usage: PackUsage): PackOrder {
  const next = emptyPackOrder();
  for (const kind of ["emoji", "sticker"] as const) {
    const installed = packs.filter(pack => pack.installed && pack.kind === kind);
    for (const pack of installed) {
      const entry = previous[kind][pack.id];
      if (entry?.installedAt === stamp(pack)) next[kind][pack.id] = entry;
    }
    // Oldest to newest: simultaneous imports keep the newest at the front.
    const added = installed.filter(pack => !next[kind][pack.id]).sort((a, b) => date(a) - date(b) || a.id.localeCompare(b.id));
    let leader = Math.max(0, usage[kind].default ?? 0, ...installed.map(pack => packOrderScore(pack.id, kind, usage, next)));
    for (const pack of added) {
      const boost = Math.max(0, leader + 2 - (usage[kind][pack.id] ?? 0));
      next[kind][pack.id] = { installedAt: stamp(pack), boost };
      leader = packOrderScore(pack.id, kind, usage, next);
    }
  }
  const unchanged = (["emoji", "sticker"] as const).every(kind =>
    Object.keys(previous[kind]).length === Object.keys(next[kind]).length &&
    Object.entries(next[kind]).every(([id, entry]) => previous[kind][id]?.installedAt === entry.installedAt && previous[kind][id]?.boost === entry.boost));
  return unchanged ? previous : next;
}

export function sortPackPreviews<T extends { id: string }>(values: T[], kind: PackKind, usage: PackUsage, order: PackOrder): T[] {
  return [...values].sort((a, b) => packOrderScore(b.id, kind, usage, order) - packOrderScore(a.id, kind, usage, order));
}
