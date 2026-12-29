export type MoonPackage = {
  amount: number;
  priceRub: number;
  priceUsd: number;
  moonsCount: number;
  popular?: true;
  extra?: true;
};

/** Shared single source of truth for Moons top-up packages (client & server). */
export const MOON_PACKAGES: readonly MoonPackage[] = [
  { amount: 50, priceRub: 45, priceUsd: 0.49, moonsCount: 1 },
  { amount: 100, priceRub: 85, priceUsd: 0.94, moonsCount: 2 },
  { amount: 150, priceRub: 125, priceUsd: 1.39, moonsCount: 3 },
  { amount: 250, priceRub: 199, priceUsd: 2.19, moonsCount: 4, popular: true },
  { amount: 500, priceRub: 389, priceUsd: 4.29, moonsCount: 5 },
  { amount: 1000, priceRub: 749, priceUsd: 8.39, moonsCount: 5, extra: true },
  { amount: 2500, priceRub: 1790, priceUsd: 20.49, moonsCount: 5, extra: true },
  { amount: 5000, priceRub: 3490, priceUsd: 39.99, moonsCount: 5, extra: true },
  { amount: 10000, priceRub: 6790, priceUsd: 77.99, moonsCount: 5, extra: true },
  { amount: 50000, priceRub: 32490, priceUsd: 374.99, moonsCount: 5, extra: true },
] as const;

export const MOON_PACKAGE_AMOUNTS: ReadonlySet<number> = new Set(MOON_PACKAGES.map(pack => pack.amount));
export const MAX_MOON_BALANCE = 2_000_000_000;
