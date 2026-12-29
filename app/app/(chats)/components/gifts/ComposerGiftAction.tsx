"use client";

import { Gift } from "lucide-react";
import { useTranslation } from "@/components/LocaleProvider";
import type { ChatSummary, ConversationResponse } from "../../types";
import { useGifts } from "./GiftProvider";

export function ComposerGiftAction({ conversation, chat, title, blocked, onOpen }: {
  conversation: ConversationResponse | null;
  chat: ChatSummary | null;
  title: string;
  blocked: boolean;
  onOpen: () => void;
}) {
  const t = useTranslation();
  const { openGifts, viewerId } = useGifts();
  const saved = Boolean(viewerId) && (conversation?.chatType === "saved" ||
    (!conversation && chat?.chatType === "saved" && chat.link === "saved"));
  const peer = conversation?.chatType === "direct" && !blocked && !chat?.isUnavailable &&
    !conversation.peer?.isBot && conversation.peer?.id !== viewerId ? conversation.peer : null;
  if (!saved && !peer) return null;
  return (
    <button
      type="button"
      onClick={() => {
        onOpen();
        if (saved) {
          openGifts({
            view: "send", target: "saved",
            peer: { id: viewerId, displayName: t("Избранное"), avatarUrl: conversation?.saved?.avatarUrl },
          });
        } else if (peer) {
          openGifts({ view: "send", peer: { id: peer.id, displayName: title || peer.displayName, avatarUrl: peer.avatarUrl } });
        }
      }}
      className="flex h-9 w-full items-center gap-3 rounded-[12px] px-2.5 text-left text-[13.5px] font-medium text-white/95 transition-colors hover:bg-white/[0.08] active:scale-[0.98]"
    >
      <Gift size={18} className="shrink-0 text-white/80" />
      <span>{saved ? t("Подарок себе") : t("Подарок")}</span>
    </button>
  );
}
