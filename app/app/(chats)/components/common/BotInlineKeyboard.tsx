"use client";
import { useTranslation } from "@/components/LocaleProvider";

import { SmoothContentUpdate } from "@/components/SmoothContentUpdate";
import { useRef, useState } from "react";
import type { BotReplyMarkup } from "@/lib/bot-api";
import { apiRequest } from "@/lib/client/http";
import { showAppToast } from "@/lib/client/app-toast";
import { BotInlineActions, BOT_INLINE_ACTION_CLASS_NAME } from "@/components/BotInlineActions";

export function BotInlineKeyboard({ markup, link, messageId }: { markup: BotReplyMarkup; link: string; messageId: string }) {
  const t = useTranslation();
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ data: string; requestId: string } | null>(null);
  async function click(data: string) {
    if (busy) return;
    const request = pending.current?.data === data ? pending.current : { data, requestId: crypto.randomUUID() };
    pending.current = request; setBusy(true);
    try { await apiRequest(`/api/bots/${encodeURIComponent(link)}/callback`, { method: "POST", body: JSON.stringify({ messageId, ...request }) }); pending.current = null; }
    catch (error) { showAppToast({ type: "error", title: error instanceof Error ? error.message : t("Не удалось нажать кнопку") }); }
    finally { setBusy(false); }
  }
  return <SmoothContentUpdate revision={JSON.stringify(markup.inline_keyboard)}><BotInlineActions keyboard>
    {markup.inline_keyboard.map((row, index) => <div className="grid min-w-0 gap-1.5" style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }} key={index}>
      {row.map((button, column) => button.url
        ? <a key={column} href={button.url} target="_blank" rel="noopener noreferrer" className={BOT_INLINE_ACTION_CLASS_NAME} title={button.text}><span className="line-clamp-2">{button.text}</span></a>
        : <button key={column} type="button" disabled={busy} className={BOT_INLINE_ACTION_CLASS_NAME} title={button.text} onClick={() => void click(button.callback_data!)}><span className="line-clamp-2">{button.text}</span></button>)}
    </div>)}
  </BotInlineActions></SmoothContentUpdate>;
}
