import { randomUUID } from "node:crypto";
import { availableGiftByKind, giftIssueLimit, type GiftItem, type GiftReceipt } from "@/lib/gifts";
import { MAX_MOON_BALANCE } from "@/lib/moon-packages";
import { getOrCreateSavedDialogInTx, SAVED_DIALOG_LINK, SAVED_DIALOG_TITLE } from "./chat";
import { invalidateChatListPayloadCache } from "./chat-list";
import { HttpError } from "./http";
import { readMoonWallet } from "./moon-wallet-snapshot";
import { showNewGiftsInProfile } from "./privacy-settings";
import { prisma } from "./prisma";
import { triggerRealtimeEvent, userPrivateChannel } from "./realtime";
import { SAVED_GIFT_RECEIPT_TITLE } from "./saved-gift-receipt";

export const WELCOME_GIFT_CAMPAIGN = "early-user-v1";
export const WELCOME_GIFT_REASON = "welcome:early-user-v1";
export const WELCOME_GIFT_KIND = "ginger-cookie";
export const WELCOME_GIFT_COUNT = 3;
export const WELCOME_GIFT_MOONS = 500;
// Strict server-side registration cutoff: only accounts created before this instant qualify.
export const WELCOME_GIFT_CUTOFF = new Date("2026-12-28T05:40:00.000Z");

type EligibilityUserRow = {
  id: string;
  createdAt: Date;
  isBot: boolean;
  isSystemAccount: boolean;
  verified: boolean;
  email: string | null;
  moonBalance: number;
};

type EclipseSender = {
  id: string;
  displayName: string;
  link: string;
  avatarUrl: string | null;
};

let cachedEclipseSender: EclipseSender | null | undefined;

async function getEclipseSender(): Promise<EclipseSender | null> {
  if (cachedEclipseSender !== undefined) return cachedEclipseSender;
  const found = await prisma.user.findFirst({
    where: { link: "eclipse", isSystemAccount: true },
    select: { id: true, displayName: true, link: true, avatarUrl: true },
  });
  cachedEclipseSender = found ?? null;
  return cachedEclipseSender;
}

function isEarlyEligibleUser(user: Pick<EligibilityUserRow, "createdAt" | "isBot" | "isSystemAccount" | "verified" | "email">): boolean {
  return (
    !user.isBot &&
    !user.isSystemAccount &&
    user.verified &&
    Boolean(user.email) &&
    user.createdAt.getTime() < WELCOME_GIFT_CUTOFF.getTime()
  );
}

/** Server-only gate used by AppLayout before rendering the modal at all. */
export async function canClaimWelcomeGift(userId: string): Promise<boolean> {
  const cookie = availableGiftByKind(WELCOME_GIFT_KIND);
  if (!cookie) return false;
  const [user, existing, issue] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, createdAt: true, isBot: true, isSystemAccount: true, verified: true, email: true },
    }),
    prisma.$queryRaw<{ userId: string }[]>`
      SELECT "userId" FROM "WelcomeGiftClaim"
      WHERE "userId" = ${userId} AND "campaign" = ${WELCOME_GIFT_CAMPAIGN}
      LIMIT 1
    `,
    prisma.moonGiftIssue.findUnique({
      where: { kind: WELCOME_GIFT_KIND },
      select: { issued: true },
    }),
  ]);
  if (!user || !isEarlyEligibleUser(user) || existing.length > 0) return false;
  return (issue?.issued ?? 0) + WELCOME_GIFT_COUNT <= giftIssueLimit(cookie);
}

function buildWelcomeSavedPayload(gift: { id: string; kind: GiftReceipt["kind"]; price: number; serialNumber: number; recipientId: string }) {
  const receipt: GiftReceipt = {
    serialNumber: gift.serialNumber,
    id: gift.id,
    kind: gift.kind,
    recipientId: gift.recipientId,
    price: gift.price,
    greeting: null,
    selfGift: true,
  };
  return {
    eventType: "gift" as const,
    title: SAVED_GIFT_RECEIPT_TITLE,
    body: "",
    metadata: { gift: receipt },
  };
}

/** Atomically verifies eligibility, prevents replays, credits 500 moons, issues 3 greeting-free ginger-cookie gifts, and logs them in Saved Messages. */
export async function claimWelcomeGift(userId: string) {
  const cookie = availableGiftByKind(WELCOME_GIFT_KIND);
  if (!cookie) throw new HttpError(409, "Подарок недоступен", { code: "GIFT_UNAVAILABLE" });
  const issueLimit = giftIssueLimit(cookie);
  const [displayed, eclipse] = await Promise.all([
    showNewGiftsInProfile(userId),
    getEclipseSender(),
  ]);

  const committed = await prisma.$transaction(async tx => {
    const [user] = await tx.$queryRaw<EligibilityUserRow[]>`
      SELECT "id", "createdAt", "isBot", "isSystemAccount", "verified", "email", "moonBalance"
      FROM "User"
      WHERE "id" = ${userId}
      FOR UPDATE
    `;
    if (!user) throw new HttpError(404, "Пользователь не найден");
    if (!isEarlyEligibleUser(user)) {
      throw new HttpError(403, "Этот подарок доступен только ранее зарегистрированным пользователям", {
        code: "NOT_ELIGIBLE",
      });
    }

    const [claimed] = await tx.$queryRaw<{ userId: string }[]>`
      INSERT INTO "WelcomeGiftClaim" ("userId", "campaign", "moonsCredited", "giftIds")
      VALUES (${userId}, ${WELCOME_GIFT_CAMPAIGN}, ${WELCOME_GIFT_MOONS}, ARRAY[]::TEXT[])
      ON CONFLICT ("userId") DO NOTHING
      RETURNING "userId"
    `;
    if (!claimed) {
      throw new HttpError(409, "Подарок уже получен", { code: "ALREADY_CLAIMED" });
    }

    if (user.moonBalance > MAX_MOON_BALANCE - WELCOME_GIFT_MOONS) {
      throw new HttpError(409, "Достигнут максимальный баланс Лун");
    }

    const [issue] = await tx.$queryRaw<{ issued: number }[]>`
      INSERT INTO "MoonGiftIssue" ("kind", "issued") VALUES (${WELCOME_GIFT_KIND}, ${WELCOME_GIFT_COUNT})
      ON CONFLICT ("kind") DO UPDATE
        SET "issued" = "MoonGiftIssue"."issued" + ${WELCOME_GIFT_COUNT}
        WHERE "MoonGiftIssue"."issued" + ${WELCOME_GIFT_COUNT} <= ${issueLimit}
      RETURNING "issued"
    `;
    if (!issue) {
      throw new HttpError(409, "Подарок закончился", { code: "SOLD_OUT" });
    }

    const savedConversationId = await getOrCreateSavedDialogInTx(tx, userId);
    const senderId = eclipse && eclipse.id !== userId ? eclipse.id : null;
    const firstSerial = issue.issued - WELCOME_GIFT_COUNT + 1;
    const baseMs = Date.now();

    const rows = Array.from({ length: WELCOME_GIFT_COUNT }, (_, offset) => ({
      id: randomUUID(),
      requestId: randomUUID(),
      serialNumber: firstSerial + offset,
      createdAt: new Date(baseMs + offset),
    }));
    const giftIds = rows.map(row => row.id);
    const lastCreatedAt = rows[rows.length - 1].createdAt;

    await tx.moonGift.createMany({
      data: rows.map(row => ({
        id: row.id,
        senderId,
        recipientId: userId,
        requestId: row.requestId,
        kind: cookie.kind,
        price: cookie.price,
        serialNumber: row.serialNumber,
        greeting: null,
        hideSender: false,
        selfPurchase: false,
        displayed,
        createdAt: row.createdAt,
      })),
    });

    await tx.message.createMany({
      data: rows.map(row => ({
        id: `gift:${row.id}`,
        senderId: userId,
        conversationId: savedConversationId,
        createdAt: row.createdAt,
        isSystemMessage: true,
        encryptionScheme: null,
        systemPayload: buildWelcomeSavedPayload({
          id: row.id,
          kind: cookie.kind,
          price: cookie.price,
          serialNumber: row.serialNumber,
          recipientId: userId,
        }),
      })),
    });

    await tx.conversation.update({
      where: { id: savedConversationId },
      data: { updatedAt: lastCreatedAt },
      select: { id: true },
    });

    // Save issued gift IDs and tag the ledger trigger in a single round-trip.
    await tx.$queryRaw`
      WITH updated AS (
        UPDATE "WelcomeGiftClaim"
        SET "giftIds" = ${giftIds}::TEXT[]
        WHERE "userId" = ${userId} AND "campaign" = ${WELCOME_GIFT_CAMPAIGN}
      )
      SELECT set_config('eclipse.moon_reason', ${WELCOME_GIFT_REASON}, true)
    `;

    await tx.user.update({
      where: { id: userId },
      data: { moonBalance: { increment: WELCOME_GIFT_MOONS } },
      select: { id: true },
    });

    const wallet = await readMoonWallet(tx, userId);
    return { savedConversationId, rows, giftIds, wallet };
  });

  const result = {
    claimed: true as const,
    moonsCredited: WELCOME_GIFT_MOONS,
    giftCount: WELCOME_GIFT_COUNT,
    giftIds: committed.giftIds,
    wallet: committed.wallet,
  };

  const publish = async () => {
    const channel = userPrivateChannel(userId);
    const tasks: Promise<unknown>[] = [
      invalidateChatListPayloadCache([userId]),
      ...committed.rows.map((row, idx) => {
        const systemPayload = buildWelcomeSavedPayload({
          id: row.id,
          kind: cookie.kind,
          price: cookie.price,
          serialNumber: row.serialNumber,
          recipientId: userId,
        });
        const collectionGift: GiftItem = {
          id: row.id,
          kind: cookie.kind,
          price: cookie.price,
          serialNumber: row.serialNumber,
          createdAt: row.createdAt.toISOString(),
          displayed,
          exchangedMoons: null,
          hideSender: false,
          greeting: null,
          senderName: eclipse?.displayName ?? null,
          senderAvatarUrl: eclipse?.avatarUrl ?? null,
          senderLink: eclipse?.link,
        };
        return triggerRealtimeEvent({
          channel,
          name: "message:new",
          data: {
            id: `gift:${row.id}`,
            chatType: "saved" as const,
            senderId: userId,
            conversationId: committed.savedConversationId,
            createdAt: row.createdAt.toISOString(),
            isSystemMessage: true,
            fromLink: SAVED_DIALOG_LINK,
            fromDisplayName: SAVED_DIALOG_TITLE,
            fromAvatarUrl: null,
            systemPayload,
            collectionGift,
            ...(idx === committed.rows.length - 1 ? { wallet: committed.wallet } : {}),
          },
        });
      }),
    ];
    const settled = await Promise.allSettled(tasks);
    if (settled.some(task => task.status === "rejected")) {
      console.warn("Welcome gift sync incomplete");
    }
  };

  return { result, publish };
}
