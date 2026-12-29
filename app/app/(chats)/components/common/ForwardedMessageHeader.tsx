"use client";
import { translate as t } from "@/lib/i18n/translate";
import { useTranslation } from "@/components/LocaleProvider";

import { MediaAvatar } from "@/components/ui/media";
import { buildInitials, generateDefaultAvatarDataUrl } from "@/lib/default-avatar";
import type { ForwardAuthor } from "@/lib/client/message-forwarding";
import { VerifiedTitle } from "./VerifiedTitle";
export function ForwardedMessageHeader({ author, selfId, onAuthorClick, compact = false, detached = false, voice = false }: { author: ForwardAuthor; compact?: boolean; detached?: boolean; voice?: boolean; selfId?: string | null; onAuthorClick?: (author: ForwardAuthor) => void }) {
  const t = useTranslation();
  const name = author.name;
  return <div data-forwarded-message data-forwarded-voice={voice || undefined} data-forwarded-detached={detached || undefined} className={detached ? "min-w-0 text-[12px] leading-4 text-inherit" : voice ? "mb-2 flex min-w-0 flex-col items-start gap-0.5 text-inherit" : compact ? "mb-1 flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-inherit" : "mb-1 text-[12px] leading-4 text-inherit"}>
    <div className={voice ? "text-[11px] leading-3.5 opacity-70" : "shrink-0 whitespace-nowrap opacity-80"}>{t("Переслано от")}</div>
    <button type="button" disabled={!onAuthorClick} onPointerDown={event=>event.stopPropagation()} onClick={event=>{event.stopPropagation();onAuthorClick?.(author);}} aria-label={t("Открыть профиль: {0}", { 0: name })} className={`${voice ? "gap-1.5 text-[12px] font-medium leading-4" : compact ? "flex-1 gap-1 font-semibold" : "mt-0.5 gap-1.5 font-semibold"} flex max-w-full min-w-0 items-center text-left transition-opacity hover:opacity-75 disabled:opacity-100`}>
      <MediaAvatar src={author.avatarUrl || generateDefaultAvatarDataUrl(name, author.link ?? "")} alt={name} fallbackText={buildInitials(name)} className={compact && !voice ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"} /><VerifiedTitle emojiStatusInteractive={false} badgeSize={voice ? 14 : 12} statusSize={voice ? 14 : compact ? 13 : 14} kind={author.kind === "channel" ? "channel" : "user"} link={author.link ?? ""}>{name}</VerifiedTitle>
    </button>
  </div>;
}
