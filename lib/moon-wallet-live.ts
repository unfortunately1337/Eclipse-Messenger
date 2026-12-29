export type MoonWalletSnapshot = { userId: string; balance: number; revision: string };

export function readMoonWalletSnapshot(value: unknown, owner: string): MoonWalletSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const snapshot = value as Partial<MoonWalletSnapshot>;
  if (snapshot.userId !== owner || !Number.isSafeInteger(snapshot.balance) || typeof snapshot.revision !== "string" ||
      !/^(?:0|[1-9]\d{0,18})$/.test(snapshot.revision)) return null;
  return { userId: owner, balance: snapshot.balance!, revision: snapshot.revision };
}

/** BigInt ledger IDs cross the wire as canonical decimal strings. */
export function compareMoonWalletRevision(next: string, previous: string | undefined) {
  return previous === undefined ? 1 : next.length - previous.length || (next === previous ? 0 : next > previous ? 1 : -1);
}
