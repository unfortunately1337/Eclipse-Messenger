import { isIP } from "node:net";

// Display only: this validates the recorded value, not its proxy source or ownership.
export function normalizeRecordedSessionIp(value?: string | null): string | null {
  const ip = value?.trim();
  if (!ip || ip.includes("%") || !isIP(ip)) return null;
  const mapped = /^::ffff:(.+)$/iu.exec(ip)?.[1];
  return mapped && isIP(mapped) === 4 ? mapped : ip;
}
