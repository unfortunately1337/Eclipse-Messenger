/** Stable keys appear in receipts and wallet history. Never reuse a retired key. */
export const GIFTS = [
  { kind: "bear", title: "Мишка", price: 15, color: "#f6a15f" },
  { kind: "chocolate-heart", title: "Коробка конфет", price: 25, color: "#e7778f" },
  { kind: "hammer", title: "Подарок", price: 35, color: "#7c8eb2" },
  { kind: "cake", title: "Праздничный торт", price: 50, color: "#f69cdb" },
  { kind: "rocket", title: "Ракета", price: 75, color: "#569fff" },
  { kind: "pink-bouquet", title: "Букет роз", price: 100, color: "#ff5597" },
  { kind: "box", title: "Сюрприз", price: 100, color: "#9b71ff" },
  { kind: "ring", title: "Кольцо с бриллиантом", price: 150, color: "#37cdf6" },
  { kind: "shark", title: "Подарок", price: 200, color: "#5b94c4" },
  { kind: "ginger-cookie", title: "Имбирный пряник", price: 250, color: "#f59a42", unique: true, issueLimit: 75000 },
  { kind: "cybertruck", title: "Подарок", price: 350, color: "#8ea4b8" },
  { kind: "frog", title: "Жаба", price: 500, color: "#77b54b" },
  { kind: "golden-toilet", title: "Подарок", price: 750, color: "#eab839" },
  { kind: "kitten", title: "Чёрный котёнок", price: 1000, color: "#957aff", unique: true, issueLimit: 1250 },
  { kind: "hockey-mask", title: "Маска", price: 1500, color: "#d7b46a", unique: true, issueLimit: 1500 },
  { kind: "cigar", title: "Сигара", price: 1500, color: "#c95b45", unique: true, issueLimit: 2000 },
  { kind: "spark-midnight", title: "M4A1", price: 5000, color: "#328eb6", unique: true },
  { kind: "spark-crimson", title: "Томпсон", price: 5000, color: "#ce6147", unique: true },
] as const;

// Historical receipts, wallet entries and collections still refer to the original gift.
const RETIRED_GIFTS = [
  { kind: "heart", title: "Крылатое сердце", price: 15, color: "#ff476e" },
  { kind: "rose", title: "Роза", price: 35, color: "#ff5597" },
  { kind: "crown", title: "Корона", price: 250, color: "#ffb427" },
] as const;

export const GIFT_ISSUE_LIMIT = 2500;
export const GIFT_TEXT_LIMIT = 240;

export type Gift = (typeof GIFTS)[number] | (typeof RETIRED_GIFTS)[number];

export function giftIssueLimit(gift: Gift): number {
  return "issueLimit" in gift && typeof gift.issueLimit === "number" ? gift.issueLimit : GIFT_ISSUE_LIMIT;
}
export type Greeting = string;
export type GiftPeer = { id: string; displayName: string; avatarUrl?: string | null };
export type GiftReceipt = {
  serialNumber?: number;
  upgradedNumber?: number | null;
  upgradedVariant?: string | null;
  upgradedAt?: string | null;
  id: string;
  kind: Gift["kind"];
  price: number;
  greeting: Greeting | null;
  recipientId: string;
  selfGift?: true;
};
export type GiftItem = {
  serialNumber?: number;
  upgradedNumber?: number | null;
  upgradedVariant?: string | null;
  upgradedAt?: string | null;
  ownerName?: string | null;
  ownerAvatarUrl?: string | null;
  ownerLink?: string;
  id: string;
  kind: Gift["kind"];
  price: number;
  createdAt: string;
  // Only present in the recipient's own collection.
  displayed?: boolean;
  pinned?: boolean;
  exchangedMoons?: number | null;
  hideSender?: boolean;
  senderName?: string | null;
  senderAvatarUrl?: string | null;
  senderLink?: string;
  greeting?: Greeting | null;
};
export type GiftPage = { items: GiftItem[]; next: string | null };

export function giftExchangeValue(price: number) {
  return Math.floor(price * 9 / 10);
}

export function availableGiftByKind(kind: unknown) {
  return GIFTS.find(gift => gift.kind === kind);
}

export function giftByKind(kind: unknown) {
  return availableGiftByKind(kind) ?? RETIRED_GIFTS.find(gift => gift.kind === kind);
}

// Profiles follow current artwork, while history and receipts keep original identity and value.
export function profileGiftArt(gift: Gift): Gift {
  const replacement = gift.kind === "heart" ? "chocolate-heart" : gift.kind === "rose" ? "pink-bouquet" : gift.kind === "crown" ? "frog" : null;
  return replacement ? availableGiftByKind(replacement)! : gift;
}

export function isGreeting(value: unknown): value is Greeting {
  return typeof value === "string" && value.trim().length > 0 && value.length <= GIFT_TEXT_LIMIT && !value.includes("\0");
}

export function giftFromOperation(reason: string | null) {
  if (!reason || !/^(gift|exchange):/.test(reason)) return;
  return giftByKind(reason.split(":")[1]);
}

export const GIFT_EXCHANGE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export function giftExchangeDeadline(createdAt: string) {
  return Date.parse(createdAt) + GIFT_EXCHANGE_WINDOW_MS;
}
