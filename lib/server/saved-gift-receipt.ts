import type { Prisma } from "@prisma/client";
import { giftByKind, giftIssueLimit } from "@/lib/gifts";
import { isValidGiftUpgradeVariant } from "@/lib/gift-upgrades";
import type { EclipseSystemPayload } from "@/lib/eclipse-system";

export const SAVED_GIFT_RECEIPT_TITLE = "Вы купили подарок себе";

/** Saved stores encrypted user messages. Only this narrow system-generated receipt is plaintext. */
export function readSavedGiftReceipt(payload: Prisma.JsonValue | null, messageId: string, senderId: string, ownerId: string): Prisma.JsonObject | null {
  if (!payload || senderId !== ownerId || typeof payload !== "object" || Array.isArray(payload)) return null;
  const system = payload as Partial<EclipseSystemPayload>;
  const gift = system.metadata?.gift;
  if (system.eventType !== "gift" || !gift || gift.selfGift !== true || gift.recipientId !== ownerId ||
      typeof gift.id !== "string" || messageId !== "gift:" + gift.id || !giftByKind(gift.kind) ||
      !Number.isSafeInteger(gift.price) || gift.price <= 0) return null;
  const definition = giftByKind(gift.kind);
  const number = gift.serialNumber;
  const serial = definition && "unique" in definition && typeof number === "number" &&
    Number.isInteger(number) && number > 0 && number <= giftIssueLimit(definition) ? { serialNumber: number } : {};
  const upgrade = definition && isValidGiftUpgradeVariant(definition.kind, gift.upgradedVariant)
    ? { upgradedVariant: gift.upgradedVariant, ...(typeof gift.upgradedAt === "string" ? { upgradedAt: gift.upgradedAt } : {}) }
    : {};
  return { eventType: "gift", title: SAVED_GIFT_RECEIPT_TITLE, body: "",
    metadata: { gift: { ...serial, ...upgrade, id: gift.id, kind: gift.kind, price: gift.price, recipientId: ownerId, greeting: null, selfGift: true } } };
}
