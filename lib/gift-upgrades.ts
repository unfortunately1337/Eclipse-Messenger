export const GIFT_UPGRADE_PRICE = 100;

export const GIFT_UPGRADES = {
  "hockey-mask": { count: 101, pad: 3, pack: "Myth_Mask_Emoji_by_TgEmodziBot", title: "Myth Mask", price: GIFT_UPGRADE_PRICE },
  cigar: { count: 50, pad: 2, pack: "Snoop_Cigar_by_TgEmodziBot", title: "Snoop Cigar", price: GIFT_UPGRADE_PRICE },
  "ginger-cookie": { count: 100, pad: 3, pack: "Ginger_Cookie_Emoji_by_TgEmodziBot", title: "Ginger Cookie", price: 75 },
  kitten: { count: 50, pad: 2, pack: "Scared_Cat_Emoji_by_TgEmodziBot", title: "Scared Cat", price: GIFT_UPGRADE_PRICE },
} as const;

export type UpgradeableGiftKind = keyof typeof GIFT_UPGRADES;

export function isUpgradeableGiftKind(kind: string): kind is UpgradeableGiftKind {
  return Object.prototype.hasOwnProperty.call(GIFT_UPGRADES, kind);
}

export function giftUpgradePrice(kind: string): number {
  return isUpgradeableGiftKind(kind) ? GIFT_UPGRADES[kind].price : GIFT_UPGRADE_PRICE;
}

export function giftUpgradedTitle(kind: string): string | null {
  return isUpgradeableGiftKind(kind) ? GIFT_UPGRADES[kind].title : null;
}

export function formatGiftUpgradeVariant(kind: UpgradeableGiftKind, index: number): string {
  return String(index).padStart(GIFT_UPGRADES[kind].pad, "0");
}

export function isValidGiftUpgradeVariant(kind: string, variant: unknown): variant is string {
  if (!isUpgradeableGiftKind(kind) || typeof variant !== "string") return false;
  const spec = GIFT_UPGRADES[kind];
  if (variant.length !== spec.pad || !/^\d+$/.test(variant)) return false;
  const num = Number.parseInt(variant, 10);
  return num >= 1 && num <= spec.count;
}

export function listGiftUpgradeVariants(kind: UpgradeableGiftKind): string[] {
  const spec = GIFT_UPGRADES[kind];
  return Array.from({ length: spec.count }, (_, idx) => String(idx + 1).padStart(spec.pad, "0"));
}

const MATTE_GIFT_UPGRADES = new Set([
  "hockey-mask/006", "hockey-mask/011", "hockey-mask/013", "hockey-mask/018",
  "hockey-mask/020", "hockey-mask/024", "hockey-mask/029", "hockey-mask/038",
  "hockey-mask/058", "hockey-mask/060", "hockey-mask/064", "hockey-mask/066",
  "hockey-mask/069", "hockey-mask/071", "hockey-mask/072", "hockey-mask/077",
  "hockey-mask/078", "hockey-mask/079", "hockey-mask/086", "hockey-mask/087",
  "hockey-mask/097", "hockey-mask/100",
  "cigar/01", "cigar/03", "cigar/06", "cigar/23", "cigar/37", "cigar/49", "cigar/50",
  "ginger-cookie/046", "ginger-cookie/047", "ginger-cookie/056", "ginger-cookie/059",
  "ginger-cookie/067", "ginger-cookie/073", "ginger-cookie/075", "ginger-cookie/087",
  "ginger-cookie/089", "ginger-cookie/090", "ginger-cookie/092", "ginger-cookie/093",
  "ginger-cookie/094", "ginger-cookie/095", "ginger-cookie/096", "ginger-cookie/097",
  "ginger-cookie/098",
]);

/** Upgraded variants that use track mattes (`tt`/`td`) need SVG because lottie-web's canvas renderer mishandles them. */
export function giftNeedsSvgRenderer(kind: string, upgradedVariant?: string | null): boolean {
  return isValidGiftUpgradeVariant(kind, upgradedVariant) && MATTE_GIFT_UPGRADES.has(`${kind}/${upgradedVariant}`);
}

export function giftArtPaths(kind: string, upgradedVariant?: string | null): { tgs: string; webp: string } {
  if (isValidGiftUpgradeVariant(kind, upgradedVariant)) {
    return {
      tgs: `/gifts/upgrades/${kind}/${upgradedVariant}.tgs`,
      webp: `/gifts/upgrades/${kind}/${upgradedVariant}.webp`,
    };
  }
  return { tgs: `/gifts/${kind}.tgs`, webp: `/gifts/${kind}.webp` };
}
