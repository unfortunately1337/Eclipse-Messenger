import { after, type NextRequest } from "next/server";
import { requireUserFromRequest } from "@/lib/server/auth";
import { verifyCsrf } from "@/lib/server/csrf";
import { GIFTS, giftIssueLimit, isGreeting } from "@/lib/gifts";
import { applyCors, handleOptions, jsonError, jsonOk } from "@/lib/server/http";
import { prisma } from "@/lib/server/prisma";
import { giftStatusQuery, collectionSchema, pinMoonGift, displayMoonGift, listMoonGifts, sendGiftSchema, sendMoonGift, giftUpdateSchema, exchangeMoonGift, upgradeMoonGift } from "@/lib/server/moon-gifts";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { readJsonBody } from "@/lib/server/request-body";
import { triggerRealtimeEvent, userPrivateChannel } from "@/lib/server/realtime";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireUserFromRequest(req);
    if (req.nextUrl.searchParams.has("stock")) {
      const issues = await prisma.moonGiftIssue.findMany({ select: { kind: true, issued: true } });
      const issuedByKind = new Map(issues.map(item => [item.kind, item.issued]));
      const soldOut = GIFTS
        .filter(gift => "unique" in gift && gift.unique && (issuedByKind.get(gift.kind) ?? 0) >= giftIssueLimit(gift))
        .map(gift => gift.kind);
      return applyCors(req, jsonOk({ soldOut }));
    }
    const ids = req.nextUrl.searchParams.get("statuses");
    if (ids !== null) {
      const rows = await prisma.moonGift.findMany({
        where: { OR: [{ recipientId: user.id }, { senderId: user.id }], id: { in: giftStatusQuery.parse(ids) } },
        select: { id: true, recipientId: true, displayed: true, exchangedMoons: true, upgradedNumber: true, upgradedVariant: true, upgradedAt: true, selfPurchase: true, greeting: true },
      });
      return applyCors(req, jsonOk(Object.fromEntries(rows.map(({ id, recipientId, displayed, exchangedMoons, upgradedNumber, upgradedVariant, upgradedAt, selfPurchase, greeting }) => {
        const upgrade = upgradedVariant ? { upgradedVariant, ...(upgradedNumber != null ? { upgradedNumber } : {}), ...(upgradedAt ? { upgradedAt: upgradedAt.toISOString() } : {}) } : {};
        if (recipientId !== user.id) {
          return [id, { id, ...(exchangedMoons !== null ? { exchanged: true } : {}), ...upgrade }];
        }
        return [id, { id, displayed, exchangedMoons, ...upgrade, ...(selfPurchase && { greeting: !upgradedVariant && isGreeting(greeting) ? greeting : null }) }];
      }))));
    }
    const query = collectionSchema.parse(Object.fromEntries(req.nextUrl.searchParams));
    return applyCors(req, jsonOk(await listMoonGifts(user.id, query)));
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user } = await requireUserFromRequest(req);
    const order = sendGiftSchema.parse(await readJsonBody(req, 2048));
    const { result, publish } = await sendMoonGift(user, order);
    // The transaction has committed. Start publishing now, not after request teardown.
    if (publish) {
      const delivery = publish();
      after(() => delivery);
    }
    return applyCors(req, jsonOk(result));
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}

export async function PATCH(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user } = await requireUserFromRequest(req);
    const input = giftUpdateSchema.parse(await readJsonBody(req, 1024));
    await enforceRateLimit({ key: `gift:display:${user.id}`, limit: 60, windowSeconds: 60 });
    const exchange = "exchange" in input ? await exchangeMoonGift(user.id, input.giftId) : null;
    const upgrade = "upgrade" in input ? await upgradeMoonGift(user.id, input.giftId) : null;
    const result = "upgrade" in input
      ? {
          giftId: input.giftId,
          displayed: upgrade!.displayed,
          pinned: upgrade!.pinned,
          upgradedVariant: upgrade!.upgradedVariant,
          upgradedNumber: upgrade!.upgradedNumber,
          upgradedAt: upgrade!.upgradedAt,
          ownerName: upgrade!.ownerName,
          ownerAvatarUrl: upgrade!.ownerAvatarUrl,
          ownerLink: upgrade!.ownerLink,
          greeting: null,
          wallet: upgrade!.wallet,
        }
      : "exchange" in input
      ? { giftId: input.giftId, displayed: false, exchangedMoons: exchange!.exchangedMoons, wallet: exchange!.wallet }
      : "pinned" in input ? await pinMoonGift(user.id, input.giftId, input.pinned)
      : await displayMoonGift(user.id, input);
    const delivery = "upgrade" in input
      ? Promise.resolve() // Client dispatches local update after roulette finishes so it doesn't spoil the reveal!
      : triggerRealtimeEvent({
          channel: userPrivateChannel(user.id), name: "gifts:changed", data: { ...result, userId: user.id },
        }).catch(() => undefined);
    after(async () => {
      await delivery;
      if (exchange?.senderId && exchange.senderId !== user.id) {
        await triggerRealtimeEvent({
          channel: userPrivateChannel(exchange.senderId), name: "gifts:changed",
          data: { giftId: input.giftId, exchanged: true, userId: user.id },
        }).catch(() => undefined);
      }
      if (upgrade?.senderId && upgrade.senderId !== user.id) {
        await triggerRealtimeEvent({
          channel: userPrivateChannel(upgrade.senderId), name: "gifts:changed",
          data: { giftId: input.giftId, upgradedVariant: upgrade.upgradedVariant, upgradedNumber: upgrade.upgradedNumber, upgradedAt: upgrade.upgradedAt, greeting: null, userId: user.id },
        }).catch(() => undefined);
      }
    });
    return applyCors(req, jsonOk(result));
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}

export function OPTIONS(req: NextRequest) {
  return handleOptions(req);
}
