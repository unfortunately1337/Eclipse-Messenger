"use client";
import { currentRealtime } from "@/lib/client/realtime/connection";
import { useLanguage, useTranslation } from "@/components/LocaleProvider";


import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { CgMenuRound } from "react-icons/cg";
import { Terminal } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { apiRequest } from "@/lib/client/http";
import { DEFAULT_BOT_CHAT_SETTINGS, hasBotCommandsMenu, type BotChatSettings, type BotMenuButton } from "@/lib/bot-chat-settings";
import { SmoothContentUpdate } from "@/components/SmoothContentUpdate";
import { anchoredMenuMotion } from "@/lib/client/panel-motion";
import { BotKeyboardMenu } from "./BotKeyboardMenu";
import { appToast as toast } from "@/lib/client/app-toast";
import { IMPORTER_BOT_LINK } from "@/lib/imported-packs";
import { IMPORTER_EMPTY_TEXT } from "@/lib/importer-copy";
import { localizeSystemText } from "@/lib/i18n/translate";

type Snapshot = { profileId: string; settings: BotChatSettings; commands: { command: string; description: string }[] };
export function useBotChatSettings({ enabled, link, chatId, userId }: { enabled: boolean; link: string | null; chatId?: string | null; userId?: string | null }) {
  const t = useTranslation();
  const { locale } = useLanguage();
  const key = enabled && link ? `${userId}:${link}:${chatId ?? ""}` : "";
  const [snapshot, setSnapshot] = useState<(Snapshot & { key: string }) | null>(null);
  const [opening, setOpening] = useState<{ key: string; open: boolean } | null>(null);
  const [commandsOpenKey, setCommandsOpenKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!key || !link) return;
    const lifetime = new AbortController();
    let pending = false;
    let invalidated = false;
    let lastLoadedAt = 0;
    const refresh = (force = false) => {
      if (lifetime.signal.aborted) return;
      if (pending) { invalidated ||= force; return; }
      pending = true;
      void apiRequest<Snapshot>(`/api/bots/${encodeURIComponent(link)}/ui${chatId ? `?chat_id=${encodeURIComponent(chatId)}` : ""}`, { cache: "no-store", signal: lifetime.signal }).then(data => {
        if (lifetime.signal.aborted) return;
        lastLoadedAt = Date.now();
        setSnapshot({ ...data, key });
      }).catch(() => {}).finally(() => {
        pending = false;
        if (invalidated) { invalidated = false; refresh(true); }
      });
    };
    refresh();
    const visible = () => { if (!document.hidden && Date.now() - lastLoadedAt > 10_000) refresh(); };
    const interval = window.setInterval(() => { if (currentRealtime()?.state !== "connected") visible(); }, 30_000);
    const onChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ conversationId?: string }>).detail;
      if (!detail?.conversationId || !chatId || detail.conversationId === chatId) refresh(true);
    };
    window.addEventListener("eclipse:bot-ui-updated", onChanged);
    window.addEventListener("eclipse:realtime-resync", onChanged);
    window.addEventListener("focus", visible);
    document.addEventListener("visibilitychange", visible);
    return () => {
      lifetime.abort();
      window.clearInterval(interval);
      window.removeEventListener("eclipse:realtime-resync", onChanged);
      window.removeEventListener("eclipse:bot-ui-updated", onChanged);
      window.removeEventListener("focus", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [key, link, chatId]);
  const current = key && snapshot?.key === key ? snapshot : null;
  const settings = useMemo(() => {
    const base = current?.settings ?? DEFAULT_BOT_CHAT_SETTINGS;
    if (link?.toLowerCase() !== IMPORTER_BOT_LINK) return base;
    return { ...base, empty_text: localizeSystemText(IMPORTER_EMPTY_TEXT, locale), input_placeholder: t(base.input_placeholder), menu: base.menu.type === "keyboard" ? { ...base.menu, button_text: t(base.menu.button_text ?? "Меню"), keyboard: base.menu.keyboard.map(row => row.map(button => ({ ...button, text: t(button.text) }))) } : base.menu };
  }, [current, link, t, locale]);
  const commands = current?.commands ?? [];
  const openingKey = useMemo(() => `${key}:${JSON.stringify(settings.menu)}`, [key, settings.menu]);
  const menuOpen = opening?.key === openingKey ? opening.open : settings.menu.type === "keyboard" && settings.menu.open_by_default !== false;
  const setMenuOpen = (open: boolean) => setOpening({ key: openingKey, open });
  async function callback(row: number, column: number) {
    if (!link || !chatId || busy) return;
    setBusy(true);
    try {
      await apiRequest(`/api/bots/${encodeURIComponent(link)}/ui`, { method: "POST", body: JSON.stringify({ chat_id: chatId, row, column, request_id: crypto.randomUUID() }) });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) toast.error(error instanceof Error ? error.message : t("Не удалось выполнить действие."));
      window.dispatchEvent(new Event("eclipse:bot-ui-updated"));
    } finally { setBusy(false); }
  }
  const commandsOpen = Boolean(key && commandsOpenKey === key && hasBotCommandsMenu(settings, commands.length));
  const setCommandsOpen = useCallback((open: boolean) => setCommandsOpenKey(open ? key : null), [key]);
  return { settings, commands, menuOpen, setMenuOpen, commandsOpen, setCommandsOpen, busy, callback };
}
export type BotChatController = ReturnType<typeof useBotChatSettings>;
export function BotMenuToggle({ controller, onMessage }: { controller: BotChatController; onMessage: (text: string) => void }) {
  const t = useTranslation();
  const reduced = useReducedMotion();
  const { settings, commands, menuOpen, setMenuOpen, commandsOpen, setCommandsOpen } = controller;
  const commandsRoot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!commandsOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !commandsRoot.current?.contains(event.target)) setCommandsOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setCommandsOpen(false);
      commandsRoot.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [commandsOpen, setCommandsOpen]);
  const menu = settings.menu;
  const showCommands = hasBotCommandsMenu(settings, commands.length);
  if (menu.type !== "keyboard" && !showCommands) return null;
  const buttonClass = "grid size-7 place-items-center rounded-full text-zinc-400 hover:bg-white/8 hover:text-zinc-100 active:scale-95 md:size-7.5";
  return <div className="composer-inline-action mb-1 mr-1 flex shrink-0 items-center gap-0.5 self-end md:mb-[5px]">
    {menu.type === "keyboard" && <button type="button" title={menu.button_text ?? t("Меню бота")} aria-label={menu.button_text ?? t("Меню бота")} aria-expanded={menuOpen} aria-controls="custom-bot-menu"
      onClick={() => { setCommandsOpen(false); setMenuOpen(!menuOpen); }} className={buttonClass}><CgMenuRound size={18} /></button>}
    {showCommands && <div className="relative" ref={commandsRoot}>
      <button type="button" title={t("Команды бота")} aria-label={t("Команды бота")} aria-expanded={commandsOpen} aria-controls="bot-commands-menu"
        onClick={() => setCommandsOpen(!commandsOpen)} className={buttonClass}><Terminal size={16} /></button>
      <AnimatePresence>{commandsOpen && <motion.div id="bot-commands-menu" role="group" aria-label={t("Команды бота")} data-liquid-glass className="app-panel-surface absolute bottom-full right-0 z-50 mb-1.5 max-h-[min(13rem,40dvh)] w-[min(13rem,72vw)] overflow-auto overscroll-contain rounded-2xl border border-white/10 bg-zinc-900/95 p-1 shadow-xl backdrop-blur-xl"
        style={{ transformOrigin: "calc(100% - 14px) calc(100% + 20px)" }} {...anchoredMenuMotion(reduced, "above")}>
        {commands.map(item => <button type="button" key={item.command} title={item.description} onClick={() => { setCommandsOpen(false); onMessage(`/${item.command}`); }} className="block min-h-9 w-full rounded-xl px-2.5 py-1 text-left leading-tight hover:bg-white/8 focus-visible:bg-white/8">
          <span className="block truncate text-[13px] font-medium text-zinc-100">/{item.command}</span>
          <span className="block truncate text-[11px] text-zinc-400">{item.description}</span>
        </button>)}
      </motion.div>}</AnimatePresence>
    </div>}
  </div>;
}
export function BotReplyMenu({ controller, material, onMessage, onUrl }: { controller: BotChatController; material: CSSProperties; onMessage: (text: string) => void; onUrl: (url: string) => void }) {
  const t = useTranslation();
  const { settings, menuOpen, busy, callback } = controller;
  const menu = settings.menu;
  if (menu.type !== "keyboard") return null;
  function select(button: BotMenuButton, row: number, column: number) {
    if (button.url) onUrl(button.url);
    else if (button.callback_data) void callback(row, column);
    else onMessage(button.message ?? button.text);
  }
  return <BotKeyboardMenu id="custom-bot-menu" open={menuOpen}>
    <SmoothContentUpdate revision={JSON.stringify(menu.keyboard)}>
    <div className="flex max-h-[40dvh] flex-col gap-2 overflow-y-auto px-0.5 pb-0.5 pt-2" aria-label={t("Меню бота")}>
      {menu.keyboard.map((row, rowIndex) => <div className="flex gap-2" key={rowIndex}>
        {row.map((button, columnIndex) => <button key={columnIndex} type="button" disabled={busy} onClick={() => select(button, rowIndex, columnIndex)} className="min-h-10 min-w-0 flex-1 break-words rounded-[14px] border border-white/8 px-3 py-2.5 text-[13.5px] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors hover:bg-white/10 active:scale-[0.98] disabled:opacity-40 cursor-pointer" style={material}>{button.text}</button>)}
      </div>)}
    </div>
    </SmoothContentUpdate>
  </BotKeyboardMenu>;
}
