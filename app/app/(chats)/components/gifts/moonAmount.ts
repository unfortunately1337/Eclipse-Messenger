import { plural } from "@/lib/i18n/translate";

export function moonAmount(amount: number) {
  return plural(amount, ["Луну", "Луны", "Лун"], "Moon");
}
