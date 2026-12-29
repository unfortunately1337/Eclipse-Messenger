"use client";

import { type ReactNode, memo, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { FaFolder } from "react-icons/fa";
import { FolderMinus } from "lucide-react";
import { LuArrowLeft, LuCheck } from "react-icons/lu";
import { motion, useReducedMotion } from "framer-motion";
import { useTranslation } from "@/components/LocaleProvider";
import { renderEmojiText } from "@/components/EmojiText";
import { showAppToast } from "@/lib/client/app-toast";
import { apiRequest, ApiRequestError } from "@/lib/client/http";
import { folderKey, markChat, filterFolder, removeChatFromFolder, type FolderDocument, type ChatFolder } from "@/lib/chat-folders";
import styles from "./ChatFolderTabs.module.css";
import type { ChatSummary } from "../types";

const url = "/api/settings/chat-folders";
const empty: ChatFolder[] = [];

export function useChatFolders(owner: string | null | undefined, chats: ChatSummary[], unread: ReadonlyMap<string, number>, muted: ReadonlySet<string>, more?: () => void) {
  const [doc, setDoc] = useState<FolderDocument>();
  const [selected, select] = useState("");
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!owner) return;
    try {
      const next = await apiRequest<FolderDocument>(url, { signal });
      if (signal?.aborted || next.owner !== owner) return;
      setDoc(prev => prev?.owner === owner && prev.version >= next.version ? prev : next);
      setFailed(false);
    } catch { if (!signal?.aborted) setFailed(true); }
  }, [owner]);
  useEffect(() => {
    select("");
    setFailed(false);
    const controller = new AbortController();
    const load = () => void refresh(controller.signal);
    load();
    window.addEventListener("online", load);
    return () => { controller.abort(); window.removeEventListener("online", load); };
  }, [refresh]);
  const current = doc && doc.owner === owner ? doc : undefined;
  const folders = current?.folders ?? empty;
  const active = folders.find(item => item.id === selected);
  const visible = useMemo(() => filterFolder(chats, active, unread, muted), [chats, active, unread, muted]);
  const save = useCallback(async (next: ChatFolder[]) => {
    if (!current) throw Error("Folders not loaded");
    const result = await apiRequest<FolderDocument>(url, {
      method: "PUT", body: JSON.stringify({ ...current, folders: next }),
    });
    setDoc(result);
  }, [current]);
  return useMemo(() => ({
    folders, active, visible, chats, muted, unread, more, select, save, failed, ready: !!current, refresh,
  }), [folders, active, visible, chats, muted, unread, more, save, failed, current, refresh]);
}

export const ChatFoldersContext = createContext<ReturnType<typeof useChatFolders> | null>(null);

export function ChatFolderTabs() {
  const model = useContext(ChatFoldersContext);
  if (!model?.folders.length) return null;
  return <FolderStrip folders={model.folders} id={model.active?.id ?? ""} select={model.select} />;
}

const FolderLabel = memo(function FolderLabel({ name }: { name: string }) {
  return <span className="pointer-events-none relative truncate">{renderEmojiText(name, { size: 18 })}</span>;
});

const FolderStrip = memo(function FolderStrip({ folders, id, select }: {
  folders: ChatFolder[];
  id: string;
  select: (id: string) => void;
}) {
  const t = useTranslation();
  const reduced = useReducedMotion();
  const strip = useRef<HTMLElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const rail = strip.current;
    if (!rail) return;
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.deltaX || !event.deltaY) return;
      const previous = rail.scrollLeft;
      rail.scrollLeft += event.deltaY;
      if (rail.scrollLeft !== previous) { event.preventDefault(); event.stopPropagation(); }
    };
    rail.addEventListener("wheel", wheel, { passive: false });
    return () => rail.removeEventListener("wheel", wheel);
  }, []);
  useEffect(() => {
    const button = selected.current;
    if (!button) return;
    const rail = button.parentElement!;
    const left = button.offsetLeft, right = left + button.offsetWidth;
    if (left < rail.scrollLeft || right > rail.scrollLeft + rail.clientWidth)
      rail.scrollTo({ left: left - (rail.clientWidth - button.offsetWidth) / 2, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [id, folders]);
  return <div className="flex shrink-0 justify-center px-3 pb-2 pt-1">
    <motion.nav ref={strip} layoutScroll aria-label={t("Папки с чатами")} className={styles.rail+" no-scrollbar"}>
      {[{ id: "", name: t("Все") }, ...folders].map(folder => (
        <button type="button" key={folder.id} ref={folder.id === id ? selected : undefined}
          aria-pressed={folder.id === id} onClick={() => select(folder.id)}
          className={styles.tab}>
          {folder.id === id && <motion.span layoutId="chat-folder-pill" className={styles.selection}
            transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 440, damping: 36 }} />}
          <FolderLabel name={folder.name} />
        </button>
      ))}
    </motion.nav>
  </div>;
});

const menuRow = "flex h-9 w-full shrink-0 items-center gap-3 rounded-[11px] px-3 text-left text-[13px] font-medium transition-colors disabled:opacity-60";

export function ChatFolderMenu({ chat, close, children }: {
  chat: ChatSummary;
  close: () => void;
  children: (button: ReactNode) => ReactNode;
}) {
  const model = useContext(ChatFoldersContext);
  const t = useTranslation();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [visited, setVisited] = useState(false);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const back = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const active = open && !!model?.folders.length;
  useEffect(() => {
    if (active) back.current?.focus({ preventScroll: true });
  }, [active]);
  if (!model?.folders.length) return <div className="flex flex-col gap-0.5">{children(null)}</div>;

  const key = folderKey(chat);
  const goBack = () => {
    setOpen(false);
    setError("");
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  };
  async function add(folder: ChatFolder) {
    if (!model || pending || folder.include.includes(key)) return;
    if (folder.include.length >= 500) return setError(t("В папке уже 500 выбранных чатов"));
    setPending(folder.id);
    setError("");
    try {
      await model.save(model.folders.map(f => f.id === folder.id ? markChat(f, key, "include") : f));
      close();
    } catch (reason) {
      if (reason instanceof ApiRequestError && reason.status === 409) {
        await model.refresh();
        setError(t("Папки изменились на другом устройстве. Проверьте список."));
      } else setError(t("Не удалось сохранить папку"));
    } finally { setPending(""); }
  }
  async function remove(folder: ChatFolder) {
    if (!model || pending) return;
    const nextFolder = removeChatFromFolder(folder, chat);
    if (nextFolder.types.length + nextFolder.include.length === 0) {
      showAppToast({ type: "error", title: t("В папке должен остаться хотя бы один чат") });
      close();
      return;
    }
    if (nextFolder.exclude.length > 500) {
      showAppToast({ type: "error", title: t("В папке уже 500 исключённых чатов") });
      close();
      return;
    }
    setPending(folder.id);
    setError("");
    try {
      await model.save(model.folders.map(f => f.id === folder.id ? nextFolder : f));
      close();
    } catch (reason) {
      if (reason instanceof ApiRequestError && reason.status === 409) {
        await model.refresh();
        showAppToast({ type: "error", title: t("Папки изменились на другом устройстве. Проверьте список.") });
      } else showAppToast({ type: "error", title: t("Не удалось сохранить папку") });
      close();
    } finally { setPending(""); }
  }
  const activeFolder = model.active;
  const inActiveFolder = Boolean(
    activeFolder && (activeFolder.include.includes(key) || filterFolder([chat], activeFolder, model.unread, model.muted).length > 0),
  );
  const action = inActiveFolder && activeFolder ? <button type="button" className={menuRow} ref={trigger} disabled={!!pending} onClick={() => void remove(activeFolder)}>
    <FolderMinus size={17} className="mx-0.5 shrink-0 text-zinc-400"/>
    <span className="min-w-0 flex-1 truncate">{t("Удалить из папки")}</span>
  </button> : <button type="button" className={menuRow} ref={trigger} aria-expanded={active} onClick={() => { setVisited(true); setOpen(true); }}>
    <FaFolder size={16} className="mx-0.5 shrink-0 text-zinc-400"/>
    <span className="min-w-0 flex-1 truncate">{t("Добавить в папку")}</span>
  </button>;
  const height = active ? 36 + Math.min(5, model.folders.length) * 38 : 150;
  const transition = { duration: reduced ? 0 : .24, ease: [0.22, 1, 0.36, 1] as const };
  return <motion.div initial={false} animate={{ height }} transition={transition}
    className="relative overflow-hidden" style={{ maxHeight: "calc(100dvh - 40px)" }}
    onKeyDown={event => {
      if (active && event.key === "Escape") { event.stopPropagation(); goBack(); }
    }}>
    <motion.div initial={false} animate={{ x: active ? "-100%" : "0%" }} transition={transition}
      className="flex h-full w-full">
      <div inert={active} className="flex w-full shrink-0 flex-col gap-0.5">{children(action)}</div>
      <div inert={!active} className="flex w-full shrink-0 flex-col gap-0.5">
        <button type="button" ref={back} className={menuRow} aria-label={t("Назад")} onClick={goBack}>
          <LuArrowLeft size={18}/>{t("Добавить в папку")}
        </button>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain no-scrollbar">
          {error && <p role="alert" className="px-3 py-1 text-xs text-red-400">{error}</p>}
          {visited && model.folders.map(folder => {
            const added = folder.include.includes(key) || filterFolder([chat], folder, model.unread, model.muted).length > 0;
            return <button type="button" key={folder.id} disabled={added || !!pending} aria-pressed={added}
              onClick={() => void add(folder)} className={menuRow+" mb-0.5 last:mb-0"}>
              <span className="min-w-0 flex-1 truncate">{renderEmojiText(folder.name, { size: 17 })}</span>
              {added && <LuCheck size={17} className="shrink-0 text-[var(--ui-accent-text)]"/>}
            </button>;
          })}
        </div>
      </div>
    </motion.div>
  </motion.div>;
}
