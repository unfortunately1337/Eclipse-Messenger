"use client";
import type { ReactNode } from "react";
import { useEntityAppearance, type VerificationKind } from "@/lib/client/verification";
import { EmojiStatusBadge } from "@/components/EmojiStatusBadge";
import { VerifiedBadge } from "../../EclipseChatUi";
import { cn } from "@/lib/utils";

export function VerifiedTitle({ children, kind, link, isBot = false, className, showDetails = false, showEmojiStatus = true, emojiStatusInteractive = true, badgeSize = 18, statusSize = 18 }: {
  children: ReactNode; kind: VerificationKind; link: string; isBot?: boolean; className?: string; showDetails?: boolean; showEmojiStatus?: boolean; emojiStatusInteractive?: boolean; badgeSize?: number; statusSize?: number;
}) {
  const appearance = useEntityAppearance(kind, link);
  return <span data-verification-entity={`${kind}:${link}`} className={cn("inline-flex w-fit min-w-0 max-w-full flex-nowrap items-center justify-start gap-1 align-middle", className)}>
    <span className="block min-w-0 shrink truncate">{children}</span>
    {(appearance.isVerified || (showEmojiStatus && kind === "user" && appearance.emojiStatusId)) && <span className="inline-flex shrink-0 flex-nowrap items-center gap-1 leading-none">
      {appearance.isVerified && <VerifiedBadge size={badgeSize} kind={kind === "user" && isBot ? "bot" : kind} showDetails={showDetails} />}
      {showEmojiStatus && kind === "user" && <EmojiStatusBadge size={statusSize} id={appearance.emojiStatusId} interactive={emojiStatusInteractive} />}
    </span>}
  </span>;
}
