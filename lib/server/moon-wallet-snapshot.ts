import type { Prisma } from "@prisma/client";
import type { MoonWalletSnapshot } from "@/lib/moon-wallet-live";
import { HttpError } from "./http";

/** One statement reads the balance and its private ledger version in the same DB snapshot. */
export async function readMoonWallet(
  db: Pick<Prisma.TransactionClient, "$queryRaw">, userId: string,
): Promise<MoonWalletSnapshot> {
  const [row] = await db.$queryRaw<{ balance: number; revision: string }[]>`
    SELECT u."moonBalance" AS balance, COALESCE((
      SELECT o."id" FROM "MoonOperation" o WHERE o."userId" = u."id"
      ORDER BY o."id" DESC LIMIT 1
    ), 0)::text AS revision FROM "User" u WHERE u."id" = ${userId}
  `;
  if (!row) throw new HttpError(404, "Wallet not found");
  return { userId, balance: row.balance, revision: row.revision };
}
