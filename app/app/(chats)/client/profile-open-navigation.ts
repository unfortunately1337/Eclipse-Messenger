import type { RefObject } from "react";
import { ApiRequestError } from "@/lib/client/api-error";
import { showAppToast } from "@/lib/client/app-toast";

type DetailsTarget = { kind: "direct" | "group" | "channel"; link: string };
type DetailsRef = RefObject<DetailsTarget | null>;
const latest = new WeakMap<DetailsRef, object>();

/** Pending navigation must not replace the currently visible target until it is authorized. */
export function beginProfileOpen(ref: DetailsRef, target: DetailsTarget, isAccountCurrent = () => true) {
  const request = {};
  let expected = ref.current;
  let opened = false;
  latest.set(ref, request);
  const isCurrent = () => latest.get(ref) === request && ref.current === expected && isAccountCurrent();
  return {
    isCurrent,
    sameTarget: () => expected?.kind === target.kind && expected.link.toLowerCase() === target.link.toLowerCase(),
    activate(link = target.link) {
      if (!isCurrent()) return false;
      expected = { kind: target.kind, link };
      ref.current = expected;
      opened = true;
      return true;
    },
    hasOpened: () => opened,
  };
}

/** Close, account switch and other navigation drop ownership of any pending result. */
export function cancelProfileOpen(ref: DetailsRef) {
  latest.delete(ref);
}

export const profileOpenAborted = (error: unknown) => error instanceof Error && error.name === "AbortError";
export const profileOpenDenied = (error: unknown) => error instanceof ApiRequestError && [401, 403, 404, 410].includes(error.status);
export function showProfileOpenFailure(error: unknown, kind: DetailsTarget["kind"] | "bot", t: (source: string) => string) {
  if (profileOpenAborted(error)) return;
  const status = error instanceof ApiRequestError ? error.status : null;
  const notFound = { direct: "Пользователь не найден", bot: "Бот не найден.", group: "Группа не найдена", channel: "Канал не найден" };
  const failed = { direct: "Не удалось загрузить профиль", bot: "Не удалось загрузить профиль", group: "Не удалось загрузить группу", channel: "Не удалось загрузить канал" };
  const title = status === 404 || status === 410 ? notFound[kind] : failed[kind];
  showAppToast({
    type: "error", title: t(title), durationMs: 4000,
    ...(status === 403 ? { description: t("Нет доступа к этому профилю") } :
      status === null || status >= 500 ? { description: t("Проверьте подключение и попробуйте ещё раз") } : {}),
  });
}
