import { expect, it } from "vitest";
import type { ImportedPack, PackKind } from "@/lib/imported-packs";
import { emptyPackUsage } from "./pack-usage";
import { emptyPackOrder, parsePackOrder, reconcilePackOrder, sortPackPreviews } from "./pack-order";

const pack = (char: string, installedAt: string, kind: PackKind = "emoji"): ImportedPack => ({
  id: `pack-${char.repeat(24)}`, kind, installedAt, title: char, sourceName: char,
  count: 0, ready: true, installed: true, items: [], revision: "v1",
});
const old = pack("a", "2026-11-01T00:00:00Z"), added = pack("b", "2026-11-21T00:00:00Z");
it("promotes a new installation ahead of a frequently used pack and default emoji", () => {
  const usage = emptyPackUsage(); usage.emoji[old.id] = 100; usage.emoji.default = 250;
  const initial = reconcilePackOrder(emptyPackOrder(), [old], usage);
  const next = reconcilePackOrder(initial, [added, old], usage);
  expect(sortPackPreviews([{ id: "default" }, old, added], "emoji", usage, next).map(p => p.id)).toEqual([added.id, old.id, "default"]);
  expect(usage.emoji).toEqual({ [old.id]: 100, default: 250 });
});
it("allows actual repeated usage to overtake the newly installed pack", () => {
  const usage = emptyPackUsage(); usage.emoji[old.id] = 40;
  const initial = reconcilePackOrder(emptyPackOrder(), [old], usage);
  const order = reconcilePackOrder(initial, [added, old], usage);
  for (let index = 0; index < 3; index++) usage.emoji[old.id]++;
  expect(sortPackPreviews([added, old], "emoji", usage, order)[0].id).toBe(old.id);
});
it("does not promote a pack again on refresh or artwork revision changes", () => {
  const usage = emptyPackUsage(), packs = [added, old];
  const order = reconcilePackOrder(emptyPackOrder(), packs, usage);
  usage.emoji[old.id] = 20;
  expect(reconcilePackOrder(order, packs.map(p => ({ ...p, revision: "v2" })), usage)).toBe(order);
  expect(sortPackPreviews(packs, "emoji", usage, order)[0].id).toBe(old.id);
});
it("orders a batch of newly imported packs by installation time and keeps kinds independent", () => {
  const sticker = pack("c", "2026-11-22T00:00:00Z", "sticker");
  const usage = emptyPackUsage(); usage.sticker[sticker.id] = 700;
  const order = reconcilePackOrder(emptyPackOrder(), [added, sticker, old], usage);
  expect(sortPackPreviews([old, added], "emoji", usage, order)[0].id).toBe(added.id);
  expect(Object.keys(order.emoji)).not.toContain(sticker.id);
});
it("cleans removed packs and promotes a reinstall using its new installation stamp", () => {
  const usage = emptyPackUsage();
  const before = reconcilePackOrder(emptyPackOrder(), [added, old], usage);
  const reinstalled = { ...old, installedAt: "2026-11-23T00:00:00Z" };
  const after = reconcilePackOrder(before, [added, reinstalled], usage);
  expect(sortPackPreviews([added, reinstalled], "emoji", usage, after)[0].id).toBe(old.id);
  expect(reconcilePackOrder(after, [added], usage).emoji[old.id]).toBeUndefined();
});
it("restores ordering across reloads and ignores malformed local storage", () => {
  const usage = emptyPackUsage();
  const order = reconcilePackOrder(emptyPackOrder(), [added, old], usage);
  expect(parsePackOrder(JSON.stringify(order))).toEqual(order);
  expect(parsePackOrder("broken")).toEqual(emptyPackOrder());
  expect(parsePackOrder(JSON.stringify({ emoji: { [old.id]: { installedAt: old.installedAt, boost: -5 }, arbitrary: { installedAt: "", boost: 5 } } }))).toEqual(emptyPackOrder());
});
