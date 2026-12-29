"use client";

import { useSettingsHistory } from "@/lib/client/use-settings-history";
import { useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { LuArrowLeft, LuCheck, LuSearch, LuSmile, LuX } from "react-icons/lu";
import { PanelNavigation } from "./PanelNavigation";
import { usePanelDirection } from "@/lib/client/use-panel-direction";
import { PANEL_SUBVIEW_VARIANTS } from "@/lib/client/panel-motion";
import { EmojiComposer, type EmojiComposerHandle } from "@/components/EmojiComposer";
import { renderEmojiText } from "@/components/EmojiText";
import TextEmojiPicker from "@/components/TextEmojiPicker";
import { useTranslation } from "@/components/LocaleProvider";
import { MediaAvatar } from "@/components/ui/media";
import { ApiRequestError } from "@/lib/client/http";
import { filterFolder, folderKey, folderTypes, markChat, validFolderName, type ChatFolder, type FolderType } from "@/lib/chat-folders";
import type { ChatSummary } from "../../types";
import { ChatFoldersContext } from "../../client/ChatFolders";
import { LottieSticker } from "./LottieSticker";

const accent = "text-[var(--ui-accent-text)]";
const card = "overflow-hidden rounded-[20px] bg-white/[0.045] p-1";
const row = "flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 py-2 text-start text-[15px] font-medium transition-colors hover:bg-current/5";
const action = "grid size-10 shrink-0 place-items-center rounded-full transition-colors hover:bg-current/10 disabled:opacity-40";
const newFolder = (name = "", types: FolderType[] = [], skipRead = false): ChatFolder => ({
  id: crypto.randomUUID(), name, types, include: [], exclude: [], skipMuted: false, skipRead,
});

function FolderCheckbox({ checked }: { checked: boolean }) {
  return <span aria-hidden className="relative grid size-[22px] shrink-0 place-items-center rounded-full border-2 transition-colors duration-200 motion-reduce:transition-none"
    style={{
      borderColor: checked ? "var(--ui-accent-solid)" : "color-mix(in srgb, currentColor 32%, transparent)",
      backgroundColor: checked ? "var(--ui-accent-solid)" : "transparent",
      color: checked ? "var(--ui-accent-contrast)" : "inherit",
    }}>
    <LuCheck size={15} strokeWidth={3} className="transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none"
      style={{ opacity: checked ? 1 : 0, transform: checked ? "scale(1)" : "scale(.4)" }}/>
  </span>;
}

function FolderAnimation({ editing }: { editing: boolean }) {
  const reduced = useReducedMotion();
  const src = editing ? "/telemoji/1f4c1" : "/telemoji/1f5c2";
  return <div aria-hidden className="relative mx-auto mt-3 size-20 [&:has(canvas)>img]:opacity-0">
    <img src={src + ".webp"} alt="" className="size-full object-contain" fetchPriority="high"/>
    {!reduced && <LottieSticker src={src + ".tgs"} renderer="canvas" visibleArtwork pixelRatioLimit={1.5} className="absolute inset-0 size-full"/>}
  </div>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-1.5"><h3 className="px-3 text-[13px] font-medium text-zinc-400">{title}</h3>
    <div data-settings-section="folders" className={card}>{children}</div></section>;
}

const chatHeight = 56;
const batch = 8;

function FolderChatList({ chats, selected, toggle, more }: {
  chats: ChatSummary[];
  selected: string[];
  toggle: (key: string) => void;
  more?: () => void;
}) {
  const t = useTranslation();
  const viewport = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(800);
  const [page, setPage] = useState(0);
  const checkedIds = useMemo(() => new Set(selected), [selected]);
  useLayoutEffect(() => {
    const node = viewport.current!;
    setHeight(node.clientHeight);
    const observer = new ResizeObserver(() => setHeight(node.clientHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Keep a batch on either side so scrolling within a batch needs no new rows.
  const start = Math.max(0, (page - 1) * batch);
  const end = Math.min(chats.length, (page + 2) * batch + Math.ceil(height / chatHeight));
  return <div ref={viewport} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-10 no-scrollbar"
    onScroll={event => {
      const next = Math.floor(event.currentTarget.scrollTop / (chatHeight * batch));
      if (next !== page) setPage(next);
    }}>
    <div style={{ paddingTop: start * chatHeight, paddingBottom: (chats.length - end) * chatHeight }}>
      {chats.slice(start, end).map((chat, index) => {
        const id = folderKey(chat), checked = checkedIds.has(id);
        return <button type="button" key={id} role="checkbox" aria-checked={checked}
          aria-posinset={start + index + 1} aria-setsize={chats.length}
          className={row} style={{ height: chatHeight }} disabled={!checked && selected.length >= 500}
          onClick={() => toggle(id)}>
          <MediaAvatar src={chat.avatarUrl ?? undefined} alt="" className="size-10 shrink-0"
            autoPlay={false} fallbackText={chat.displayName.slice(0, 1)}/>
          <span className="min-w-0 flex-1 truncate">{chat.displayName}</span>
          <FolderCheckbox checked={checked}/>
        </button>;
      })}
    </div>
    {!chats.length && <p className="py-6 text-center text-sm text-zinc-400">{t("Ничего не найдено")}</p>}
    {more && <button className={row+" justify-center "+accent} type="button" onClick={more}>{t("Загрузить ещё")}</button>}
  </div>;
}

export function SettingsFolders({ back, desktop }: { back: () => void; desktop: boolean }) {
  const model = useContext(ChatFoldersContext);
  const t = useTranslation();
  const reduced = useReducedMotion();
  const [draft, setDraft] = useState<ChatFolder | null>(null);
  const [list, setList] = useState<"include" | "exclude" | null>(null);
  const [query, setQuery] = useState("");
  const [picker, setPicker] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<EmojiComposerHandle>(null);
  const screen = list ?? draft?.id ?? "overview";
  const direction = usePanelDirection(list ? 2 : draft ? 1 : 0, screen);
  const results = useMemo(() => draft && !list && model ? filterFolder(model.chats, draft, model.unread, model.muted) : [],
    [model?.chats, model?.unread, model?.muted, draft, list]);
  const selectedChats = useMemo(() => {
    const included = new Set(draft?.include), excluded = new Set(draft?.exclude);
    const chats = model?.chats ?? [];
    return {
      include: included.size ? chats.filter(c => included.has(folderKey(c))) : [],
      exclude: excluded.size ? chats.filter(c => excluded.has(folderKey(c))) : [],
    };
  }, [model?.chats, draft?.include, draft?.exclude]);
  const normalized = query.trim().replace(/^@/, "").toLowerCase();
  const matches = useMemo(() => {
    const chats = model?.chats ?? [];
    if (!list || !normalized) return chats;
    return chats.filter(c => [c.displayName, c.link, c.contactAlias].some(s => s?.toLowerCase().includes(normalized)));
  }, [model?.chats, list, normalized]);
  useSettingsHistory("folders", Number(!!draft) + Number(!!list) + Number(picker) + Number(deleting), () => {
    if (!saving) goBack();
  });
  if (!model) return null;
  const { folders, save, select } = model;
  const labels = { personal: t("Личные чаты"), groups: t("Группы"), channels: t("Каналы"), bots: t("Боты"), saved: t("Избранное") };
  const existing = folders.some(f => f.id === draft?.id);
  const name = draft?.name.trim() ?? "";
  const valid = validFolderName(name) && !!(draft?.types.length || draft?.include.length);

  const recommendations = [
    { name: t("Непрочитанные"), types: [...folderTypes], skipRead: true },
    ...(["personal", "groups", "channels", "bots"] as const).map(type => ({ name: labels[type], types: [type], skipRead: false })),
  ].filter(r => !folders.some(f => f.name === r.name || (!f.skipMuted && f.skipRead === r.skipRead && !f.include.length && !f.exclude.length && r.types.length === f.types.length && f.types.every(type => (r.types as FolderType[]).includes(type)))));
  const title = list === "include" ? t("Добавить чаты") : list ? t("Исключения") : draft ? existing ? t("Изменить папку") : t("Новая папка") : t("Папки с чатами");
  function reset() {
    setPicker(false); setDeleting(false); setError(""); setDraft(null);
  }
  function goBack() {
    if (deleting) setDeleting(false);
    else if (picker) setPicker(false);
    else if (list) { setList(null); setQuery(""); }
    else if (draft) reset();
    else back();
  }
  async function commit(remove = false) {
    if (!draft || saving || !model || (!remove && !valid)) return;
    if (!remove && (["все", "all"].includes(name.toLowerCase()) || folders.some(f => f.id !== draft.id && f.name.toLowerCase() === name.toLowerCase()))) {
      setError(t("Это название уже занято")); return;
    }
    const next = { ...draft, name };
    setSaving(true);
    try {
      await save(remove ? folders.filter(f => f.id !== draft.id) : existing ? folders.map(f => f.id === draft.id ? next : f) : [...folders, next]);
      if (!remove) select(draft.id);
      else if (model.active?.id === draft.id) select("");
      reset();
    } catch (reason) {
      if (reason instanceof ApiRequestError && reason.status === 409) {
        reset(); await model.refresh(); setError(t("Папки изменились на другом устройстве. Проверьте список."));
      } else setError(t("Не удалось сохранить папку"));
    } finally { setSaving(false); }
  }
  return <PanelNavigation direction={direction} className="h-full min-h-0 grid-rows-[minmax(0,1fr)]">
    <motion.div key={screen} variants={PANEL_SUBVIEW_VARIANTS} custom={direction} initial="initial" animate="animate" exit="exit"
      className="flex h-full min-h-0 flex-col" onKeyDown={e => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (!saving) goBack(); }
  }}>
    <header className="flex h-14 shrink-0 items-center gap-3 px-4">
      <button type="button" className={action} aria-label={t("Назад")} disabled={saving} onClick={goBack}><LuArrowLeft size={22}/></button>
      <h2 className="min-w-0 flex-1 truncate text-xl font-semibold">{title}</h2>
      {draft && <button type="button" className={action} aria-label={t("Сохранить")} disabled={!list && (!valid || saving || !model.ready || deleting)}
        onClick={() => list ? goBack() : void commit()}><LuCheck size={23}/></button>}
    </header>
    <div className={list ? "flex min-h-0 flex-1 flex-col px-3" : "min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-10 no-scrollbar [contain:layout_paint]"}>
      {error && <p role="alert" className="px-3 py-2 text-sm text-red-400">{error}</p>}
      {!model.ready ? <div className="p-5 text-center text-sm text-zinc-400">{model.failed ?
        <button type="button" onClick={() => void model.refresh()}>{t("Повторить")}</button> : t("Загрузка...")}</div> :
      <div className={list ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-5"}>
      {!draft ? <>
        <div className="text-center">
          <FolderAnimation editing={false}/>
          <p className="mx-auto mt-2 max-w-[280px] text-balance text-center text-[13px] leading-[18px] text-zinc-400">{t("Выберите типы чатов или добавьте отдельные переписки. Папки появятся под поиском.")}</p>
        </div>
        <Section title={t("Мои папки")}>
          {folders.length < 30 && <button type="button" className={row+" "+accent} onClick={() => setDraft(newFolder())}>{t("Создать папку")}</button>}
          <div className={row+" text-zinc-400"}><span className="flex-1">{t("Все")}</span></div>
          {folders.map(f => <button type="button" key={f.id} className={row} onClick={() => setDraft(f)}>
            <span className="pointer-events-none min-w-0 flex-1 truncate">{renderEmojiText(f.name,{size:20})}</span>
          </button>)}
        </Section>
        {recommendations.length > 0 && folders.length < 30 && <Section title={t("Рекомендации")}>
          {recommendations.map(r => <button type="button" key={r.name} className={row} onClick={() => setDraft(newFolder(r.name, r.types, r.skipRead))}>
            <span className="flex-1">{r.name}</span><span className="inline-flex h-8 items-center rounded-full px-4 text-[14px] leading-none tracking-[-0.015em]" style={{ backgroundColor: "var(--ui-accent-solid)", color: "var(--ui-accent-contrast)", fontFamily: '"Inter", system-ui, sans-serif', fontWeight: 550 }}>{t("Создать")}</span>
          </button>)}
        </Section>}
      </> : list ? <>
        <label className="flex shrink-0 items-center gap-2 rounded-full bg-[var(--ui-panel,#252529)] px-4 py-2.5">
          <LuSearch size={18} className="text-zinc-400"/><input className="min-w-0 flex-1 bg-transparent text-sm outline-none" placeholder={t("Поиск")} value={query} onChange={e => setQuery(e.target.value)}/>
          {query && <button type="button" aria-label={t("Очистить")} onClick={()=>setQuery("")}><LuX size={17}/></button>}
        </label>
        <FolderChatList key={normalized} chats={matches} selected={draft[list]} more={model.more}
          toggle={id => setDraft(markChat(draft, id, list))}/>
      </> : <>
        <FolderAnimation editing/>
        <Section title={t("Название папки")}>
          <div className="flex items-center gap-1 px-2">
            <EmojiComposer ref={input} value={draft.name} onValueChange={value => { setError(""); setDraft({...draft,name:value.replace(/[\r\n]/g," ")}); }}
              placeholder={t("Название папки")} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault();}}
              className="min-w-0 flex-1 px-1 py-3 text-base outline-none empty:before:text-zinc-400 empty:before:content-[attr(data-placeholder)]"/>
            <button type="button" aria-label={t("Эмодзи")} aria-expanded={picker} className={action+" "+(picker?accent:"text-zinc-400")} onClick={()=>{input.current?.blur();setPicker(!picker);}}><LuSmile size={22}/></button>
          </div>
          <AnimatePresence>{picker && <motion.div initial={{height:0,opacity:0}} animate={{height:"auto",opacity:1}} exit={{height:0,opacity:0}} transition={{duration:reduced?0:.22}} className="overflow-hidden">
            <div className="h-[min(290px,42dvh)] px-2 pb-2"><TextEmojiPicker mobile={!desktop} onSelect={value=>input.current?.insertText(value,false)}/></div>
          </motion.div>}</AnimatePresence>
          {name && !validFolderName(name) && <p className="px-3 pb-2 text-xs text-red-400">{t("До 24 символов")}</p>}
        </Section>
        <Section title={t("Типы чатов")}>
          {folderTypes.map(type => {
            const checked = draft.types.includes(type);
            return <button key={type} type="button" role="checkbox" aria-checked={checked} className={row}
              onClick={()=>setDraft({...draft,types:checked?draft.types.filter(k=>k!==type):[...draft.types,type]})}>
              <span className="flex-1">{labels[type]}</span>
              <FolderCheckbox checked={checked}/>
            </button>;
          })}
        </Section>
        {(["include","exclude"] as const).map(field => <Section key={field} title={field==="include"?t("Всегда добавлять"):t("Исключения")}>
          <button type="button" className={row+" "+accent} onClick={()=>{setPicker(false);setList(field);}}>
            <span className="flex-1">{field==="include"?t("Добавить чаты"):t("Исключить чаты")}</span>
            {draft[field].length || null}
          </button>
          {selectedChats[field].map(c=><button type="button" key={folderKey(c)} role="checkbox" aria-checked={true} className={row+" [content-visibility:auto] [contain-intrinsic-size:auto_32px]"} onClick={()=>setDraft(markChat(draft,folderKey(c),field))}>
            <span className="min-w-0 flex-1 truncate">{c.displayName}</span><FolderCheckbox checked/>
          </button>)}
          {field==="exclude" && (["skipRead","skipMuted"] as const).map(k=><button type="button" key={k} className={row} role="checkbox" aria-checked={draft[k]} onClick={()=>setDraft({...draft,[k]:!draft[k]})}>
            <span className="flex-1">{k==="skipRead"?t("Прочитанные"):t("Без звука")}</span><FolderCheckbox checked={draft[k]}/>
          </button>)}
        </Section>)}
        <p className="px-3 text-sm text-zinc-400">{t("Чатов в папке")} · {results.length}. {t("Исключения имеют приоритет.")}</p>
        {existing && <div className="text-center">
          <AnimatePresence initial={false} mode="wait">
            {deleting ? <motion.div key="confirm" initial={{opacity:0,y:6}} animate={{opacity:1,y:0}} exit={{opacity:0,y:4}}
              transition={{duration:reduced?0:.18}} onAnimationStart={() => {
                requestAnimationFrame(() => document.getElementById("folder-confirm-delete")?.scrollIntoView({block:"nearest",behavior:reduced?"instant":"smooth"}));
              }} id="folder-confirm-delete" className="scroll-mb-5">
              <p className="text-sm text-zinc-400">{t("Чаты останутся в разделе «Все».")}</p>
              <button type="button" disabled={saving} onClick={()=>void commit(true)} className={row+" justify-center text-red-400"}>{t("Подтвердить удаление")}</button>
              <button type="button" disabled={saving} className={row+" justify-center"} onClick={()=>setDeleting(false)}>{t("Отмена")}</button>
            </motion.div> : <motion.button type="button" key="delete" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
              transition={{duration:reduced?0:.12}} disabled={saving} onClick={()=>setDeleting(true)} className={row+" justify-center text-red-400"}>{t("Удалить папку")}</motion.button>}
          </AnimatePresence>
        </div>}
      </>}
      </div>}
    </div>
    </motion.div>
  </PanelNavigation>;
}
