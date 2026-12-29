import { randomInt } from "node:crypto";
import type { MoonGift, Prisma } from "@prisma/client";
import { z } from "zod";
import { GIFT_EXCHANGE_WINDOW_MS, availableGiftByKind, giftExchangeValue, giftByKind, giftIssueLimit, isGreeting, type GiftItem, type GiftPage, type GiftReceipt } from "@/lib/gifts";
import { giftUpgradePrice, isUpgradeableGiftKind, isValidGiftUpgradeVariant, listGiftUpgradeVariants } from "@/lib/gift-upgrades";
import { getOrCreateDirectConversationInTx, getOrCreateSavedDialogInTx, SAVED_DIALOG_LINK, SAVED_DIALOG_TITLE } from "./chat";
import { SAVED_GIFT_RECEIPT_TITLE } from "./saved-gift-receipt";
import { invalidateChatListPayloadCache } from "./chat-list";
import { HttpError } from "./http";
import { enforceMessageRateLimit } from "./message-rate-limit";
import { canUserStartConversation, getPrivacyDisplayName, getPrivacySettingsBatch, showNewGiftsInProfile, shouldHideUsername } from "./privacy-settings";
import { prisma } from "./prisma";
import { readMoonWallet } from "./moon-wallet-snapshot";
import { triggerRealtimeEvent, userPrivateChannel } from "./realtime";
import { publishMessagePush } from "./web-push";

const userId = z.string().min(1).max(128);
export const sendGiftSchema = z.strictObject({
  recipientId: userId,
  target: z.enum(["direct", "saved"]).default("direct"),
  kind: z.string().min(1).max(32),
  expectedPrice: z.number().int().positive(),
  greeting: z.string().trim().refine(value => !value || isGreeting(value)).nullish().transform(value => value || null),
  hideSender: z.boolean().default(true),
  requestId: z.uuid(),
});
export const visibilitySchema = z.strictObject({ giftId: z.uuid(), displayed: z.boolean() });
export const giftUpdateSchema = z.union([
  visibilitySchema,
  z.strictObject({ giftId: z.uuid(), pinned: z.boolean() }),
  z.strictObject({ giftId: z.uuid(), exchange: z.literal(true) }),
  z.strictObject({ giftId: z.uuid(), upgrade: z.literal(true) }),
]);
export const giftStatusQuery = z.string().transform(ids => ids.split(",")).pipe(z.array(z.uuid()).min(1).max(40));
export const collectionSchema = z.strictObject({
  profileId: userId.optional(),
  before: z.uuid().optional(),
  giftId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(30).default(24),
});
type GiftOrder = z.infer<typeof sendGiftSchema>;

type GiftItemRow = Pick<MoonGift, "id" | "kind" | "serialNumber" | "upgradedNumber" | "upgradedVariant" | "upgradedAt" | "createdAt" | "price" | "hideSender" | "greeting" | "selfPurchase"> &
  Partial<Pick<MoonGift, "pinned" | "displayed" | "exchangedMoons">> & { sender: Person | null; recipient?: Person | null };

function projectGiftItem(viewerId: string, row: GiftItemRow, mine: boolean,
  settings: ReturnType<Awaited<ReturnType<typeof getPrivacySettingsBatch>>["get"]> | null,
  ownerSettings?: ReturnType<Awaited<ReturnType<typeof getPrivacySettingsBatch>>["get"]> | null,
): GiftItem | null {
  const gift = giftByKind(row.kind);
  if (!gift) return null;
  const sender = row.sender;
  const owner = row.recipient;
  const upgraded = Boolean(row.upgradedVariant && isValidGiftUpgradeVariant(row.kind, row.upgradedVariant));
  return {
    ...(row.serialNumber && { serialNumber: row.serialNumber }),
    ...(upgraded ? {
      upgradedVariant: row.upgradedVariant,
      ...(row.upgradedNumber != null ? { upgradedNumber: row.upgradedNumber } : {}),
      ...(row.upgradedAt ? { upgradedAt: row.upgradedAt.toISOString() } : {}),
      ...(owner ? {
        ownerName: ownerSettings ? getPrivacyDisplayName(viewerId, owner.id, owner.displayName, ownerSettings) : owner.displayName,
        ownerAvatarUrl: owner.avatarUrl ?? null,
        ownerLink: !ownerSettings || !shouldHideUsername(viewerId, owner.id, ownerSettings) ? owner.link : undefined,
      } : {}),
    } : {}),
    ...(row.pinned ? { pinned: true } : {}),
    id: row.id, kind: gift.kind, price: row.price, createdAt: row.createdAt.toISOString(),
    ...(mine ? { exchangedMoons: row.exchangedMoons, displayed: row.displayed, hideSender: row.hideSender } : {}),
    ...(mine || !row.hideSender ? {
      senderName: sender && settings ? getPrivacyDisplayName(viewerId, sender.id, sender.displayName, settings) : null,
      senderAvatarUrl: sender?.avatarUrl ?? null,
      senderLink: sender && settings && !shouldHideUsername(viewerId, sender.id, settings) ? sender.link : undefined,
      greeting: !upgraded && isGreeting(row.greeting) ? row.greeting : null,
    } : !upgraded && row.selfPurchase && row.displayed === true && isGreeting(row.greeting) ? {
      // Only a new, explicitly showcased self purchase opts its caption into public view,
      // never the anonymous sender's identity or past gifts' captions.
      greeting: row.greeting,
    } : {}),
  };
}

export async function listMoonGifts(viewerId: string, query: z.infer<typeof collectionSchema>): Promise<GiftPage> {
  const recipientId = query.profileId ?? viewerId;
  const mine = recipientId === viewerId;
  const rows = await prisma.moonGift.findMany({
    where: { recipientId, exchangedMoons: mine && query.giftId ? undefined : null, displayed: mine ? undefined : true, id: query.giftId },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    ...(query.before ? { cursor: { id: query.before }, skip: 1 } : {}),
    take: query.limit + 1,
    select: {
      id: true, kind: true, serialNumber: true, upgradedNumber: true, upgradedVariant: true, upgradedAt: true, price: true, createdAt: true,
      hideSender: true, greeting: true, selfPurchase: true, displayed: true, pinned: true, sender: { select: person }, recipient: { select: person },
      ...(mine ? { exchangedMoons: true } : {}),
    },
  });
  const page = rows.slice(0, query.limit);
  const privacy = await getPrivacySettingsBatch(page.flatMap(row => {
    const ids: string[] = [];
    if ((mine || !row.hideSender) && row.sender) ids.push(row.sender.id);
    if (row.upgradedVariant && row.recipient) ids.push(row.recipient.id);
    return ids;
  }));
  const items = page.flatMap(row => {
    const item = projectGiftItem(viewerId, row, mine, row.sender && privacy.get(row.sender.id), row.recipient && privacy.get(row.recipient.id));
    return item ? [item] : [];
  });
  return { items, next: rows.length > query.limit ? rows[query.limit - 1].id : null };
}

export function pinMoonGift(recipientId: string, giftId: string, pinned: boolean) {
  return prisma.$transaction(async tx => {
    // Serialize the limit check across tabs and devices.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${recipientId} FOR UPDATE`;
    const where = { id: giftId, recipientId, displayed: true, exchangedMoons: null };
    if (pinned && await tx.moonGift.count({ where: { recipientId, pinned, id: { not: giftId } } }) >= 3) {
      throw new HttpError(409, "Можно закрепить до 3 подарков");
    }
    const result = await tx.moonGift.updateMany({ where, data: { pinned } });
    if (!result.count) throw new HttpError(404, "Подарок не найден");
    return { giftId, pinned, displayed: true };
  });
}

export async function displayMoonGift(viewerId: string, { giftId, displayed }: z.infer<typeof visibilitySchema>) {
  const changed = await prisma.moonGift.updateMany({
    where: { id: giftId, recipientId: viewerId, exchangedMoons: null },
    data: { displayed, pinned: false },
  });
  if (!changed.count) throw new HttpError(404, "Подарок не найден");
  return { giftId, displayed, pinned: false };
}

export async function exchangeMoonGift(recipientId: string, giftId: string) {
  return prisma.$transaction(async tx => {
    const gift = await tx.moonGift.findFirst({
      where: { id: giftId, recipientId }, select: { kind: true, price: true, createdAt: true, senderId: true, upgradedVariant: true },
    });
    if (!gift) throw new HttpError(404, "Подарок не найден");
    if (gift.upgradedVariant) throw new HttpError(409, "Улучшенный подарок нельзя обменять");
    const cutoff = new Date(Date.now() - GIFT_EXCHANGE_WINDOW_MS);
    if (gift.createdAt <= cutoff) throw new HttpError(410, "Срок обмена подарка истёк");
    const exchangedMoons = giftExchangeValue(gift.price);
    const claimed = await tx.moonGift.updateMany({
      where: { id: giftId, recipientId, exchangedMoons: null, upgradedVariant: null, createdAt: { gt: cutoff } },
      data: { displayed: false, pinned: false, exchangedMoons },
    });
    if (!claimed.count) throw new HttpError(409, "Подарок уже обменян");
    const reason = "exchange:" + gift.kind + ":" + giftId;
    await tx.$executeRaw`SELECT set_config('eclipse.moon_reason', ${reason}, true)`;
    await tx.user.update({
      where: { id: recipientId }, data: { moonBalance: { increment: exchangedMoons } }, select: { id: true },
    });
    return { senderId: gift.senderId, giftId, displayed: false, exchangedMoons, wallet: await readMoonWallet(tx, recipientId) };
  });
}

export async function upgradeMoonGift(recipientId: string, giftId: string) {
  return prisma.$transaction(async tx => {
    // Lock wallet first so balance check + deduction + upgrade commit atomically.
    const [walletRow] = await tx.$queryRaw<{ moonBalance: number }[]>`
      SELECT "moonBalance" FROM "User" WHERE "id" = ${recipientId} FOR NO KEY UPDATE`;
    if (!walletRow) throw new HttpError(404, "Пользователь не найден");
    const gift = await tx.moonGift.findFirst({
      where: { id: giftId, recipientId },
      select: { kind: true, serialNumber: true, senderId: true, displayed: true, pinned: true, exchangedMoons: true, upgradedVariant: true, recipient: { select: person } },
    });
    if (!gift) throw new HttpError(404, "Подарок не найден");
    if (gift.exchangedMoons !== null) throw new HttpError(409, "Подарок уже обменян");
    if (gift.upgradedVariant) throw new HttpError(409, "Подарок уже улучшен");
    if (gift.serialNumber === null || !isUpgradeableGiftKind(gift.kind)) {
      throw new HttpError(409, "Этот подарок нельзя улучшить");
    }
    const upgradePrice = giftUpgradePrice(gift.kind);
    if (walletRow.moonBalance < upgradePrice) {
      throw new HttpError(409, "Недостаточно Лун", { code: "LOW_BALANCE", balance: walletRow.moonBalance });
    }
    const variants = listGiftUpgradeVariants(gift.kind);
    const upgradedVariant = variants[randomInt(0, variants.length)];
    const upgradedAt = new Date();
    const [issue] = await tx.$queryRaw<{ upgraded: number }[]>`
      INSERT INTO "MoonGiftIssue" ("kind", "issued", "upgraded") VALUES (${gift.kind}, 1, 1)
      ON CONFLICT ("kind") DO UPDATE SET "upgraded" = "MoonGiftIssue"."upgraded" + 1
      RETURNING "upgraded"`;
    const upgradedNumber = issue.upgraded;
    const claimed = await tx.moonGift.updateMany({
      where: { id: giftId, recipientId, exchangedMoons: null, upgradedVariant: null },
      data: { upgradedVariant, upgradedAt, upgradedNumber, greeting: null },
    });
    if (!claimed.count) throw new HttpError(409, "Подарок уже улучшен");
    const reason = "upgrade:" + gift.kind + ":" + giftId;
    await tx.$executeRaw`SELECT set_config('eclipse.moon_reason', ${reason}, true)`;
    await tx.user.update({
      where: { id: recipientId, moonBalance: { gte: upgradePrice } },
      data: { moonBalance: { decrement: upgradePrice } },
      select: { id: true },
    });
    return {
      senderId: gift.senderId,
      giftId,
      displayed: gift.displayed,
      pinned: gift.pinned,
      upgradedVariant,
      upgradedNumber,
      upgradedAt: upgradedAt.toISOString(),
      ownerName: gift.recipient.displayName,
      ownerAvatarUrl: gift.recipient.avatarUrl ?? null,
      ownerLink: gift.recipient.link,
      wallet: await readMoonWallet(tx, recipientId),
    };
  });
}

const person = { id: true, displayName: true, link: true, avatarUrl: true } as const;
type Person = Prisma.UserGetPayload<{ select: typeof person }>;
const receiptId = (id: string) => `gift:${id}`;

function buildReceipt(record: MoonGift) {
  const gift = giftByKind(record.kind);
  if (!gift) throw new HttpError(409, "Подарок недоступен");
  const selfGift = record.selfPurchase;
  const receipt: GiftReceipt = {
    ...(record.serialNumber && { serialNumber: record.serialNumber }),
    ...(record.upgradedVariant && isValidGiftUpgradeVariant(record.kind, record.upgradedVariant) ? {
      upgradedVariant: record.upgradedVariant,
      ...(record.upgradedNumber != null ? { upgradedNumber: record.upgradedNumber } : {}),
      ...(record.upgradedAt ? { upgradedAt: record.upgradedAt.toISOString() } : {}),
    } : {}),
    id: record.id, kind: gift.kind, recipientId: record.recipientId, price: record.price,
    greeting: !selfGift && !record.upgradedVariant && isGreeting(record.greeting) ? record.greeting : null,
    ...(selfGift && { selfGift: true as const }),
  };
  return {
    eventType: "gift" as const, title: selfGift ? SAVED_GIFT_RECEIPT_TITLE : "Подарок", body: "", metadata: { gift: receipt },
  };
}

function chatEvent(record: MoonGift, conversationId: string, peer: Person) {
  return {
    id: receiptId(record.id), chatType: record.selfPurchase ? "saved" as const : "direct" as const,
    senderId: record.senderId!, conversationId, createdAt: record.createdAt.toISOString(), isSystemMessage: true,
    fromLink: record.selfPurchase ? SAVED_DIALOG_LINK : peer.link,
    fromDisplayName: record.selfPurchase ? SAVED_DIALOG_TITLE : peer.displayName,
    fromAvatarUrl: record.selfPurchase ? null : peer.avatarUrl,
    systemPayload: buildReceipt(record),
  };
}

async function commitOrder(tx: Prisma.TransactionClient, senderId: string, order: GiftOrder, allowedToStart: boolean, displayed: boolean) {
  const selfGift = order.target === "saved";
  // Serialize spending per wallet, including retries on other app instances.
  // NO KEY UPDATE still permits references from simultaneous incoming gifts.
  const [wallet] = await tx.$queryRaw<{ moonBalance: number }[]>`
    SELECT "moonBalance" FROM "User" WHERE "id" = ${senderId} AND NOT "isBot" AND NOT "isSystemAccount"
      AND (NOT ${selfGift}::boolean OR ("verified" AND "email" IS NOT NULL)) FOR NO KEY UPDATE`;
  if (!wallet) throw new HttpError(403, "Отправка подарков недоступна");
  const previous = await tx.moonGift.findUnique({
    where: { senderId_requestId: { senderId, requestId: order.requestId } },
  });
  if (previous) {
    if (previous.selfPurchase !== selfGift || previous.kind !== order.kind || previous.recipientId !== order.recipientId ||
        previous.price !== order.expectedPrice || previous.greeting !== order.greeting || previous.hideSender !== order.hideSender) {
      throw new HttpError(409, "Запрос уже использован для другого подарка");
    }
    const message = await tx.message.findFirst({
      where: { id: receiptId(previous.id), ...(selfGift && { conversation: { type: "saved", ownerUserId: senderId, isSystem: true } }) },
      select: { conversationId: true },
    });
    return { record: previous, conversationId: message?.conversationId, wallet: await readMoonWallet(tx, senderId), replay: true };
  }

  // Validate new purchases only after the idempotent-retry branch above.
  const gift = availableGiftByKind(order.kind);
  if (!gift) throw new HttpError(400, "Подарок недоступен");
  if (gift.price !== order.expectedPrice) throw new HttpError(409, "Цена изменилась. Откройте каталог заново");
  if (wallet.moonBalance < gift.price) {
    throw new HttpError(409, "Недостаточно Лун", { code: "LOW_BALANCE", balance: wallet.moonBalance });
  }
  const conversationId = selfGift
    ? await getOrCreateSavedDialogInTx(tx, senderId)
    : await getOrCreateDirectConversationInTx(tx, senderId, order.recipientId);
  if (!allowedToStart && !await tx.message.findFirst({ where: { conversationId }, select: { id: true } })) {
    throw new HttpError(403, "Пользователь ограничил новые сообщения");
  }

  // A single row per edition serializes buyers across wallets and app instances.
  // The counter rolls back with a failed debit and survives exchanges/account removal.
  let serialNumber: number | null = null;
  if ("unique" in gift && gift.unique) {
    const [issue] = await tx.$queryRaw<{ issued: number }[]>`
      INSERT INTO "MoonGiftIssue" ("kind", "issued") VALUES (${gift.kind}, 1)
      ON CONFLICT ("kind") DO UPDATE SET "issued" = "MoonGiftIssue"."issued" + 1
      WHERE "MoonGiftIssue"."issued" < ${giftIssueLimit(gift)}
      RETURNING "issued"`;
    if (!issue) throw new HttpError(409, "Распродан", { code: "SOLD_OUT" });
    serialNumber = issue.issued;
  }
  const createdAt = new Date();
  const record = await tx.moonGift.create({
    data: {
      serialNumber, senderId, recipientId: order.recipientId, requestId: order.requestId,
      kind: gift.kind, price: gift.price, greeting: order.greeting, hideSender: order.hideSender, selfPurchase: selfGift, displayed, createdAt,
    },
  });
  // The existing database trigger writes exactly one MoonOperation for this debit.
  await tx.$executeRaw`SELECT set_config('eclipse.moon_reason', ${`gift:${gift.kind}:${record.id}`}, true)`;
  await tx.user.update({
    where: { id: senderId, moonBalance: { gte: gift.price } },
    data: { moonBalance: { decrement: gift.price } }, select: { id: true },
  });
  await tx.message.create({
    data: {
      id: receiptId(record.id), senderId, conversationId, createdAt,
      isSystemMessage: true, systemPayload: buildReceipt(record), encryptionScheme: null,
    },
    select: { id: true },
  });
  await tx.conversation.update({ where: { id: conversationId }, data: { updatedAt: createdAt }, select: { id: true } });
  return { record, conversationId, wallet: await readMoonWallet(tx, senderId), replay: false };
}

async function buyOwnGift(sender: Person, order: GiftOrder) {
  // The target tenant is derived exclusively from the authenticated account.
  if (order.recipientId !== sender.id) throw new HttpError(403, "Этот подарок можно купить только себе");
  await enforceMessageRateLimit(sender.id, "saved");
  const displayed = await showNewGiftsInProfile(sender.id);
  const { record, conversationId, wallet, replay } = await prisma.$transaction(tx =>
    commitOrder(tx, sender.id, { ...order, recipientId: sender.id }, true, displayed),
  ).catch((error: unknown) => {
    // Older databases reject this before committing; report the confirmed schema conflict,
    // not the ambiguous transport error that would suggest repeating a possibly charged order.
    if (error instanceof Error && (
      (error.message.includes("MoonGift_check") && error.message.includes("23514")) ||
      (error.message.includes("selfPurchase") && (/column.+does not exist/i.test(error.message) || ("code" in error && error.code === "P2022")))
    )) throw new HttpError(409, "Покупка себе ещё не подключена на сервере", { code: "SELF_GIFT_MIGRATION_REQUIRED" });
    throw error;
  });
  const message = conversationId ? chatEvent(record, conversationId, sender) : null;
  const item = record.exchangedMoons === null ? projectGiftItem(sender.id, { ...record, sender }, true, null) : null;
  const collectionGift = item ? { ...item, senderName: sender.displayName, senderLink: sender.link } : null;
  const result = { id: record.id, balance: wallet.balance, wallet, message, replay, collectionGift };
  if (replay || !message) return { result, publish: null };
  return {
    result,
    publish: async () => {
      const results = await Promise.allSettled([
        invalidateChatListPayloadCache([sender.id]),
        triggerRealtimeEvent({ channel: userPrivateChannel(sender.id), name: "message:new",
          data: { ...message, wallet, collectionGift } }),
      ]);
      if (results.some(task => task.status === "rejected")) console.warn("Saved gift sync incomplete");
    },
  };
}

export async function sendMoonGift(sender: Person, order: GiftOrder) {
  if (order.target === "saved") return buyOwnGift(sender, order);
  if (sender.id === order.recipientId) throw new HttpError(400, "Нельзя отправить подарок себе");
  if (!giftByKind(order.kind)) throw new HttpError(400, "Подарок недоступен");
  await enforceMessageRateLimit(sender.id, `direct:${order.recipientId}`);
  const recipient = await prisma.user.findFirst({
    where: { id: order.recipientId, isBot: false, isSystemAccount: false, verified: true, email: { not: null } },
    select: person,
  });
  if (!recipient) throw new HttpError(404, "Этому пользователю нельзя отправить подарок");
  const privacy = await getPrivacySettingsBatch([sender.id, recipient.id]);
  const canStart = canUserStartConversation(sender.id, recipient.id, privacy.get(recipient.id)!);
  const { record, conversationId, wallet, replay } = await prisma.$transaction(tx =>
    commitOrder(tx, sender.id, order, canStart, privacy.get(recipient.id)!.showNewGifts),
  );
  const peer = { ...recipient, displayName: getPrivacyDisplayName(sender.id, recipient.id, recipient.displayName, privacy.get(recipient.id)!) };
  const message = conversationId ? chatEvent(record, conversationId, peer) : null;
  const result = { id: record.id, balance: wallet.balance, wallet, message, replay };
  if (replay || !conversationId || !message) return { result, publish: null };

  const author = { ...sender, displayName: getPrivacyDisplayName(recipient.id, sender.id, sender.displayName, privacy.get(sender.id)!) };
  // Private to the recipient, exactly the projection they can read in their own collection.
  const collectionGift = projectGiftItem(recipient.id, { ...record, sender }, true, privacy.get(sender.id));
  const publish = async () => {
    const results = await Promise.allSettled([
      invalidateChatListPayloadCache([sender.id, recipient.id]),
      triggerRealtimeEvent({ channel: userPrivateChannel(sender.id), name: "message:new", data: { ...message, wallet } }),
      triggerRealtimeEvent({ channel: userPrivateChannel(recipient.id), name: "message:new", data: { ...chatEvent(record, conversationId, author), collectionGift } }),
      publishMessagePush(recipient.id, {
        messageId: message.id, chatId: author.link, senderId: author.id, senderName: author.displayName,
        senderAvatar: author.avatarUrl, text: "New message", createdAt: message.createdAt,
      }),
    ]);
    if (results.some(task => task.status === "rejected")) console.warn("Gift notification delivery incomplete");
  };
  return { result, publish };
}
