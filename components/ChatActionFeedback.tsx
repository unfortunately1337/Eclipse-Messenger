"use client";

import type { CSSProperties } from "react";
import type { ChatActionPanelState } from "@/app/app/(chats)/types";
import { AnimatedToastIcon } from "./AnimatedToastIcon";

/** Shared by the composer toast and the no-open-chat notification. */
export function ChatActionFeedback({ panel, style, translate, animationReady = true }: { panel: ChatActionPanelState; style?: CSSProperties; translate: (text: string) => string; animationReady?: boolean }) {
  return <div data-chat-action-toast style={style} className={`pointer-events-auto mx-auto flex w-full items-center gap-2.5 rounded-[24px] border px-4 py-2 text-white shadow-[0_22px_52px_rgba(0,0,0,0.5)] ${style ? "" : "border-white/4 bg-zinc-950/96"}`}>
    <div className={`flex h-7 w-7 shrink-0 items-center justify-center ${panel.icon === "success" ? "text-emerald-400" : "text-white/92"}`}>
      <AnimatedToastIcon key={panel.id} icon={panel.icon} active={animationReady} />
    </div>
    <div className="min-w-0 flex-1 text-[13px] font-medium leading-4 text-white/94">{translate(panel.message)}</div>
    {panel.actionLabel && panel.onAction && <button type="button" onClick={panel.onAction} className="shrink-0 text-[12px] font-semibold text-white/92 transition-colors hover:text-white">{panel.actionLabel}</button>}
  </div>;
}
