"use client";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { Plus, Search, Smile, X } from "lucide-react";
import {
  TbMoodSmile, TbMoodHappy, TbMoodSad, TbHeart, TbMoodAngry, TbPaw, TbUser, TbHandStop, TbSun,
  TbPlant2, TbApple, TbDeviceGamepad2, TbConfetti, TbPlane, TbClock, TbBulb, TbCategory, TbFlag, TbSearch,
} from "react-icons/tb";
import Link from "next/link";
import { usePackLibrary } from "./PackLibraryProvider";
import { PackMedia } from "./PackMedia";
import { InlineEmoji } from "./InlineEmoji";
import { useLanguage, useTranslation } from "./LocaleProvider";
import { DEFAULT_ANIMATED_EMOJIS } from "@/lib/client/default-animated-emojis";
import { createEmojiMatcher, sortPickerEmoji, type EmojiFilter } from "@/lib/client/emoji-picker-categories";
import { IMPORTER_BOT_LINK, importedEmojiToken, type PackItem, type PackKind } from "@/lib/imported-packs";
import { useReducedMotion } from "framer-motion";
import { resolvePackItem } from "@/lib/client/pack-items";
import { sortPackPreviews } from "@/lib/client/pack-order";

import { useVirtualViewport } from "@/lib/client/use-virtual-viewport";

type PickerItem = PackItem | { id: string; emoji: string; native: true };
let defaultItems: PickerItem[] | undefined;
function getDefaultItems() {
  return defaultItems ??= sortPickerEmoji(DEFAULT_ANIMATED_EMOJIS.map(emoji => ({ id: emoji, emoji, native: true as const })));
}
const emojiFilters = [
  ["faces", "Лица", TbMoodSmile],
  ["joy", "Радость", TbMoodHappy],
  ["sad", "Грустные эмодзи", TbMoodSad],
  ["love", "Любовь", TbHeart],
  ["angry", "Злые эмодзи", TbMoodAngry],
  ["animals", "Животные", TbPaw],
  ["people", "Люди", TbUser],
  ["hands", "Руки и части тела", TbHandStop],
  ["weather", "Погода", TbSun],
  ["plants", "Растения", TbPlant2],
  ["food", "Еда и напитки", TbApple],
  ["activities", "Спорт и игры", TbDeviceGamepad2],
  ["celebrations", "Праздники", TbConfetti],
  ["travel", "Путешествия", TbPlane],
  ["time", "Время", TbClock],
  ["objects", "Предметы", TbBulb],
  ["symbols", "Символы", TbCategory],
  ["flags", "Флаги", TbFlag],
] as const;

// During a dev hot update the previous icon subset can still be in memory.
const SearchIcon = TbSearch ?? Search;

export default function AccountPackPicker({ kind, includeDefault = false, onEmoji, onSticker, selectedId, mobile = false, showRecent = false, standardOnly = false }: {
  kind: PackKind; includeDefault?: boolean; onEmoji?: (value: string, id?: string) => void;
  onSticker?: (item: PackItem) => void; selectedId?: string | null; mobile?: boolean; showRecent?: boolean; standardOnly?: boolean;
}) {
  const t = useTranslation(), packLibrary = usePackLibrary(), reduced = useReducedMotion();
  const library = standardOnly ? null : packLibrary;
  const { locale } = useLanguage();
  const packs = useMemo(() => library?.packs.filter(pack => pack.kind === kind) ?? [], [library?.packs, kind]);
  const previews = useMemo(() => {
    const values = [...(includeDefault ? [{ id: "default", title: "Default", items: [] }] : []), ...packs.map(pack => ({ id: pack.id, title: pack.title, items: pack.items }))];
    return library ? sortPackPreviews(values, kind, library.usage, library.order) : values;
  }, [includeDefault, packs, library?.usage, library?.order, kind]);
  const [selection, setSelection] = useState(includeDefault ? "default" : ""), [search, setSearch] = useState("");
  const [emojiFilter, setEmojiFilter] = useState<EmojiFilter | null>(null);
  const deferredSearch = useDeferredValue(search.trim());
  const globalSearch = kind === "emoji" && Boolean(search.trim() || emojiFilter);
  const [loadingAll, setLoadingAll] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  // One draw per opening, shared by recent items and virtualized Default rows.
  const [gamePreviewSeed] = useState(() => Math.random().toString(36));
  const [previewId, setPreviewId] = useState<string | null>(null);
  const activeId = selection === "default" && includeDefault ? "default" : packs.some(pack => pack.id === selection) ? selection : includeDefault ? "default" : packs[0]?.id ?? "";
  const active = packs.find(pack => pack.id === activeId);
  const loading = Boolean(active && active.items.length < active.count);
  const load = library?.load;
  const viewport = useRef<HTMLDivElement>(null);
  const packStrip = useRef<HTMLDivElement>(null), drag = useRef<{ id: number; x: number; left: number; moved: boolean } | null>(null), dragged = useRef(false);
  const filterStrip = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchInputId = useId();
  const [searchCompact, setSearchCompact] = useState(false);
  const keepSearchOpen = useRef(false);
  const view = useVirtualViewport(viewport, { top: 0, height: 240, width: 350 });
  const navigateToPack = useRef(false);
  const [navigationVersion, setNavigationVersion] = useState(0);
  const recentIds = library?.recent[kind];
  const [resolvedRecent, setResolvedRecent] = useState<PackItem[]>([]);
  useEffect(() => {
    if (!showRecent || !recentIds?.length) return;
    let live = true;
    void Promise.all(recentIds.filter(id => id.startsWith("tg-")).map(resolvePackItem)).then(values => {
      if (live) setResolvedRecent(values.filter((item): item is NonNullable<typeof item> => Boolean(item) && item?.kind === kind));
    });
    return () => { live = false; };
  }, [showRecent, recentIds, kind]);
  useEffect(() => {
    if (!globalSearch && active && active.items.length < active.count && load) void load(active.id).catch(() => {});
  }, [active, globalSearch, load]);
  const searchablePackIds = packs.filter(pack => pack.ready).map(pack => pack.id).join(" ");
  useEffect(() => {
    if (!globalSearch || !searchablePackIds || !load) return;
    const queue = searchablePackIds.split(" ");
    let cancelled = false;
    let failed = false;
    setLoadingAll(true);
    setLoadFailed(false);
    const worker = async () => {
      while (!cancelled && queue.length) {
        const id = queue.shift()!;
        try { await load(id); } catch { failed = true; }
      }
    };
    void Promise.all([worker(), worker()]).then(() => {
      if (cancelled) return;
      setLoadingAll(false);
      setLoadFailed(failed);
    });
    return () => { cancelled = true; };
  }, [globalSearch, searchablePackIds, load, loadAttempt]);
  useEffect(() => {
    const strips = [packStrip.current, filterStrip.current].filter((strip): strip is HTMLDivElement => strip !== null);
    const wheel = (event: WheelEvent) => {
      const strip = event.currentTarget as HTMLDivElement;
      if (strip === filterStrip.current) keepSearchOpen.current = false;
      if (strip.scrollWidth <= strip.clientWidth || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      event.preventDefault(); event.stopPropagation();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? strip.clientWidth : 1);
      strip.scrollBy({ left: delta, behavior: reduced ? "instant" : "smooth" });
    };
    strips.forEach(strip => strip.addEventListener("wheel", wheel, { passive: false }));
    return () => strips.forEach(strip => strip.removeEventListener("wheel", wheel));
  }, [kind, reduced]);
  const resetScroll = () => { if (viewport.current) viewport.current.scrollTop = 0; };
  const openEmojiSearch = () => {
    keepSearchOpen.current = true;
    setSearchCompact(false);
    searchInput.current?.focus({ preventScroll: true });
  };
  const items: PickerItem[] = useMemo(() => {
    if (activeId === "default") return getDefaultItems();
    const values = active?.items ?? [];
    // Imported packs retain the author's order, including repeated emoji.
    if (kind === "emoji" || !search) return values;
    return values.filter(item => item.emoji.includes(search) || active?.title.toLowerCase().includes(search.toLowerCase()));
  }, [activeId, active, kind, search]);
  const matches = useMemo(() => {
    if (!globalSearch) return [];
    const match = createEmojiMatcher(emojiFilter, deferredSearch, locale);
    return previews.flatMap(pack => {
      const values = pack.id === "default" ? getDefaultItems() : pack.items;
      const found = values.filter(item => match(item.emoji, pack.title));
      return found.length ? [{ title: pack.title, items: found }] : [];
    });
  }, [globalSearch, emojiFilter, deferredSearch, locale, previews]);
  const columns = kind === "emoji" ? Math.max(5, Math.min(7, Math.floor(view.width / 42))) : 4;
  const rowHeight = kind === "emoji" ? mobile ? 46 : 44 : Math.floor(view.width / columns);
  const recentItems: PickerItem[] = useMemo(() => !showRecent || search || globalSearch ? [] : (recentIds ?? []).flatMap<PickerItem>(id => {
    if (kind === "emoji" && !id.startsWith("tg-") && DEFAULT_ANIMATED_EMOJIS.includes(id)) return [{ id, emoji: id, native: true }];
    const item = resolvedRecent.find(value => value.id === id);
    return item && packs.some(pack => pack.id === item.packId) ? [item] : [];
  }), [showRecent, search, globalSearch, recentIds, kind, resolvedRecent, packs]);
  const { rows, height, packOffset } = useMemo(() => {
  const rows: { top: number; height: number; title?: string; items?: PickerItem[]; recent?: boolean }[] = [];
  let height = 0;
  const heading = (title: string, recent = false) => {
    rows.push({ top: height, height: 25, title, recent }); height += 25;
  };
  const cells = (values: PickerItem[], recent = false) => {
    for (let index = 0; index < values.length; index += columns) {
      rows.push({ top: height, height: rowHeight, items: values.slice(index, index + columns), recent }); height += rowHeight;
    }
  };
  if (recentItems.length) { heading(t("Недавние"), true); cells(recentItems, true); }
  const packOffset = height;
  if (globalSearch) {
    for (const pack of matches) { heading(pack.title); cells(pack.items); }
  } else if (items.length) {
    heading(activeId === "default" ? "Default" : active?.title ?? t("Мои наборы"));
    cells(items);
  }
  return { rows, height, packOffset };
  }, [columns, rowHeight, recentItems, globalSearch, matches, activeId, active?.title, items, t]);
  useEffect(() => {
    if (globalSearch || !navigateToPack.current) return;
    const animation = requestAnimationFrame(() => {
      if (!navigateToPack.current) return;
      viewport.current?.scrollTo({ top: packOffset, behavior: reduced ? "instant" : "smooth" });
    });
    return () => cancelAnimationFrame(animation);
  }, [globalSearch, activeId, packOffset, navigationVersion, loading, reduced]);
  const choose = (item: PickerItem) => {
    library?.rememberUsed(kind, item.id, "native" in item ? "default" : item.packId);
    if ("native" in item) onEmoji?.(item.emoji);
    else if (kind === "emoji") onEmoji?.(importedEmojiToken(item.id), item.id);
    else onSticker?.(item);
  };
  const noItems = globalSearch ? !matches.length : !items.length;
  const awaitingPacks = globalSearch && (loadingAll || deferredSearch !== search.trim());
  return <div data-account-pack-picker={kind} className="flex h-full min-h-0 min-w-0 flex-col gap-1">
    {!standardOnly && <div ref={packStrip} data-text-emoji-packs role="group" aria-label={t(kind === "emoji" ? "Наборы эмодзи" : "Наборы стикеров")}
      className="no-scrollbar flex w-full min-w-0 shrink-0 touch-pan-x items-center justify-start overflow-x-auto overflow-y-hidden overscroll-x-contain cursor-grab active:cursor-grabbing"
      onPointerDown={event => { if (event.pointerType !== "mouse" || event.button !== 0) return; event.currentTarget.scrollTo({ left: event.currentTarget.scrollLeft, behavior: "instant" }); dragged.current = false; drag.current = { id: event.pointerId, x: event.clientX, left: event.currentTarget.scrollLeft, moved: false }; }}
      onPointerMove={event => {
        const current = drag.current; if (!current || current.id !== event.pointerId || !(event.buttons & 1)) return;
        const delta = event.clientX - current.x; if (!current.moved && Math.abs(delta) < 5) return;
        if (!current.moved) { current.moved = true; event.currentTarget.setPointerCapture(event.pointerId); }
        event.preventDefault(); event.currentTarget.scrollLeft = current.left - delta;
      }}
      onPointerUp={event => { if (drag.current?.id === event.pointerId) { dragged.current = drag.current.moved; drag.current = null; } }}
      onPointerCancel={() => { drag.current = null; dragged.current = false; }}
      onClickCapture={event => { if (dragged.current) { dragged.current = false; event.preventDefault(); event.stopPropagation(); } }}>
      {previews.map(pack => <button type="button" key={pack.id} title={pack.title} aria-label={pack.title} aria-pressed={!globalSearch && activeId === pack.id} onPointerEnter={() => { if (!globalSearch && pack.id !== "default") void load?.(pack.id).catch(() => {}); }} onFocus={() => { if (!globalSearch && pack.id !== "default") void load?.(pack.id).catch(() => {}); }} onMouseDown={event => event.preventDefault()} onClick={event => {
        if (globalSearch) { setEmojiFilter(null); setSearch(""); }
        navigateToPack.current = true;
        setSelection(pack.id);
        setNavigationVersion(value => value + 1);
        event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduced ? "instant" : "smooth" });
      }} className="grid h-9 min-w-0 shrink-0 basis-[12.5%] place-items-center bg-transparent transition-transform active:scale-90">{pack.id === "default" ? <InlineEmoji emoji="😀" size={28} /> : pack.items[0] && <PackMedia item={pack.items[0]} className="size-7 max-w-full" playing={false} />}</button>)}
      {previews.length < 8 && <Link href={`/app?chat=${IMPORTER_BOT_LINK}&chatType=direct`} prefetch={false} data-add-pack title={t("Добавить набор")} aria-label={t("Добавить набор")} className="grid h-9 min-w-0 shrink-0 basis-[12.5%] place-items-center bg-transparent transition-transform active:scale-90"><span className="grid size-7 place-items-center rounded-full bg-white/10 text-zinc-300"><Plus size={16} /></span></Link>}
    </div>}
    <div data-pack-search data-search-compact={kind === "emoji" && searchCompact || undefined} className="mb-0.5 flex h-9 min-w-0 shrink-0 items-center rounded-full bg-white/[0.05] pl-3 pr-1 text-zinc-400">
      {kind === "emoji" ? <button type="button" aria-label={t("Открыть поиск")} aria-expanded={!searchCompact} aria-controls={searchInputId}
        onClick={openEmojiSearch} className="grid h-full w-5 shrink-0 place-items-center rounded-full text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200">
        <SearchIcon size={17} strokeWidth={1.9} aria-hidden="true" />
      </button> : <label htmlFor={searchInputId} className="mr-1.5 grid h-full shrink-0 place-items-center"><SearchIcon size={17} strokeWidth={1.9} aria-hidden="true" /></label>}
      <div className={`flex h-full min-w-0 items-center overflow-hidden ${kind !== "emoji" ? "flex-1 pr-2" : `shrink-0 transition-[width,opacity] duration-200 ease-[cubic-bezier(.22,.78,.28,1)] motion-reduce:transition-none ${searchCompact ? "pointer-events-none w-0 opacity-0" : search ? "w-[min(39%,114px)] opacity-100" : "w-[52px] opacity-100"}`}`}>
        <input id={searchInputId} ref={searchInput} tabIndex={searchCompact ? -1 : undefined} aria-hidden={searchCompact || undefined}
          aria-label={t(kind === "emoji" ? "Поиск эмодзи" : "Поиск в наборе")} value={search} onChange={event => { navigateToPack.current = false; resetScroll(); setSearch(event.target.value); }}
          placeholder={t("Поиск")} className="ml-1 min-w-0 flex-1 bg-transparent text-[13px] text-zinc-100 outline-none" />
        {kind === "emoji" && search && <button type="button" tabIndex={searchCompact ? -1 : undefined} aria-hidden={searchCompact || undefined}
          aria-label={t("Очистить поиск")} onMouseDown={event => event.preventDefault()}
          onClick={() => { navigateToPack.current = false; resetScroll(); setSearch(""); }} className="grid size-6 shrink-0 place-items-center rounded-full hover:bg-white/10"><X size={14} /></button>}
      </div>
      {kind === "emoji" && <div ref={filterStrip} role="group" aria-label={t("Категории эмодзи")}
        onPointerDown={() => { keepSearchOpen.current = false; }}
        onKeyDown={() => { keepSearchOpen.current = false; }}
        onScroll={event => {
          if (event.currentTarget.scrollLeft <= 2) {
            keepSearchOpen.current = false;
            setSearchCompact(false);
          } else if (event.currentTarget.scrollLeft >= 8 && !keepSearchOpen.current) {
            if (document.activeElement === searchInput.current) searchInput.current?.blur();
            setSearchCompact(true);
          }
        }}
        className="no-scrollbar ml-1 flex h-full min-w-0 flex-1 touch-pan-x items-center gap-0.5 overflow-x-auto overscroll-x-contain">
        {emojiFilters.map(([id, label, Icon = Smile]) => <button key={id} type="button" title={t(label)} aria-label={t(label)} aria-pressed={emojiFilter === id}
          data-emoji-filter={id} onMouseDown={event => event.preventDefault()} onClick={() => {
            navigateToPack.current = false;
            resetScroll();
            setEmojiFilter(current => current === id ? null : id);
          }} className={`grid size-7 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline focus-visible:outline-1 ${emojiFilter === id ? "bg-neutral-500/20 text-neutral-700 dark:text-neutral-300" : "text-neutral-500 hover:bg-neutral-500/10 dark:text-neutral-400"}`}>
          <Icon size={19} strokeWidth={1.85} aria-hidden="true" />
        </button>)}
      </div>}
    </div>
    <div ref={viewport} data-pack-viewport className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain" onWheel={() => { navigateToPack.current = false; }} onTouchMove={() => { navigateToPack.current = false; }} onKeyDown={event => { if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(event.key)) navigateToPack.current = false; }}>
      <div className="relative" style={{ height: navigationVersion && !globalSearch && height ? Math.max(height, packOffset + view.height) : height }}>
        {rows.filter(row => row.top + row.height >= view.top - rowHeight && row.top <= view.top + view.height + rowHeight).map(row => row.title ? <div key={row.top} data-recent-heading={row.recent || undefined} data-active-pack-heading={!row.recent || undefined} className="absolute flex w-full items-center gap-2 px-2 text-[12px] font-semibold text-zinc-400" style={{ top: row.top, height: row.height }}><span className="min-w-0 truncate">{row.title}</span></div> : <div key={row.top} className="absolute w-full" style={{ top: row.top, height: row.height }}>{row.items?.map((item, index) => <button key={item.id} data-pack-item data-recent-item={row.recent || undefined} type="button" title={item.emoji} aria-label={item.emoji} aria-pressed={selectedId === item.id} onMouseDown={event => event.preventDefault()}
          onPointerEnter={event => { if (event.pointerType === "mouse") setPreviewId(item.id); }}
          onPointerLeave={() => setPreviewId(null)}
          onFocus={() => setPreviewId(item.id)}
          onBlur={() => setPreviewId(null)}
          onClick={() => choose(item)}
          className={`absolute flex items-center justify-center rounded-full bg-transparent ${kind === "emoji" ? "p-1" : "p-2"} transition-transform active:scale-90`} style={{ left: `${index * 100 / columns}%`, width: `${100 / columns}%`, height: rowHeight }}>
          <span aria-hidden className={`absolute inset-1 rounded-full ${selectedId === item.id ? "bg-white/12" : "hover:bg-white/[0.06]"}`} />
          {"native" in item ? <InlineEmoji gamePreviewSeed={gamePreviewSeed} previewOnly={previewId !== item.id} emoji={item.emoji} size={34} /> : <PackMedia item={item} playing={!globalSearch || previewId === item.id} className={kind === "emoji" ? "size-[34px]" : "size-full"} />}
        </button>)}</div>)}
      </div>
      {noItems && (globalSearch || !loading) && <div className="flex min-h-36 flex-col items-center justify-center gap-3 px-5 text-center text-[13px] text-zinc-400">
        <span>{t(awaitingPacks ? "Загрузка..." : search || globalSearch ? "Ничего не найдено" : "Добавьте свой первый набор")}</span>
        {!standardOnly && !search && !globalSearch && <a href={`/app?chat=${IMPORTER_BOT_LINK}&chatType=direct`} className="rounded-full bg-white/8 px-4 py-2 font-medium text-zinc-100">@{IMPORTER_BOT_LINK}</a>}
      </div>}
      {globalSearch && !awaitingPacks && loadFailed && <button type="button" onClick={() => setLoadAttempt(value => value + 1)} className="block w-full px-3 py-2 text-left text-xs text-zinc-400 hover:text-zinc-100">{t("Повторить загрузку наборов")}</button>}
    </div>
  </div>;
}
