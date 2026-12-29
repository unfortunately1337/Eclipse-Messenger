import type { NextRequest } from "next/server";
import { requireUserFromRequest } from "@/lib/server/auth";
import { applyCors, handleOptions, HttpError, jsonError, jsonOk } from "@/lib/server/http";
import { prisma } from "@/lib/server/prisma";
import { readMoonWallet } from "@/lib/server/moon-wallet-snapshot";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireUserFromRequest(req);
    const filter = req.nextUrl.searchParams.get("history");
    if (filter !== null) {
      const before = req.nextUrl.searchParams.get("before");
      if (!["all", "debits", "credits"].includes(filter) ||
          (before !== null && (!/^[1-9]\d{0,18}$/.test(before) || BigInt(before) > BigInt("9223372036854775807")))) {
        throw new HttpError(400, "Некорректные параметры истории");
      }
      const pageSize = 20;
      const rows = await prisma.moonOperation.findMany({
        where: {
          userId: user.id,
          id: before ? { lt: BigInt(before) } : undefined,
          amount: filter === "credits" ? { gt: 0 } : filter === "debits" ? { lt: 0 } : undefined,
        },
        orderBy: { id: "desc" },
        take: pageSize + 1,
        select: { id: true, amount: true, reason: true, createdAt: true },
      });
      const page = rows.slice(0, pageSize);
      const giftIds = page.flatMap(row => {
        const id = /^gift:[a-z-]+:([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})$/.exec(row.reason ?? "")?.[1];
        return id ? [id] : [];
      });
      const recipients = giftIds.length ? await prisma.moonGift.findMany({
        where: { id: { in: giftIds }, senderId: user.id },
        select: { id: true, recipient: { select: { displayName: true } } },
      }) : [];
      const names = new Map(recipients.map(row => [row.id, row.recipient.displayName]));
      return applyCors(req, jsonOk({
        operations: page.map(row => ({
          ...row, id: row.id.toString(), recipientName: names.get(row.reason?.split(":")[2] ?? ""),
        })),
        next: rows.length > pageSize ? rows[pageSize - 1].id.toString() : null,
      }));
    }
    return applyCors(req, jsonOk(await readMoonWallet(prisma, user.id)));
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}

// Keep the wallet read-only until payments are verified on the server.
export function OPTIONS(req: NextRequest) {
  return handleOptions(req);
}
