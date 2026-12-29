"use client";

import { memo, useLayoutEffect, useRef, useState, type ReactNode } from "react";

const FETCH_AHEAD = 220;
const SMALL_GRID = 18;

function scrollParent(node: HTMLElement): HTMLElement | null {
  for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    if (/^(auto|scroll|overlay)$/.test(getComputedStyle(parent).overflowY)) return parent;
  }
  return null;
}

type Metrics = { first: number; last: number; columns: number; pitch: number; gap: number };

// Window changes keep the same render callback. Only newly visible cells need work.
function Cell<T>({ item, index, render }: {
  item: T; index: number; render: (item: T, index: number) => ReactNode;
}) {
  return render(item, index);
}
const GridCell = memo(Cell) as typeof Cell;

/** Rows must be uniform. Mark each rendered cell with data-grid-index. */
export function VirtualGrid<T extends { id: string }>({ items, render, className, columns: initialColumns = 1, loadNext, overscan = 5, attributes }: {
  items: readonly T[];
  render: (item: T, index: number) => ReactNode;
  className: string;
  columns?: number;
  overscan?: number;
  loadNext?: () => void;
  attributes?: Record<`data-${string}`, number | boolean | undefined>;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const next = useRef(loadNext);
  const [windowing, setWindowing] = useState<Metrics>({ first: 0, last: initialColumns === 1 ? 14 : 4, columns: initialColumns, pitch: 0, gap: 0 });
  const [focused, setFocused] = useState<string | null>(null);
  const [pendingFocus, setPendingFocus] = useState<number | null>(null);
  const canLoad = Boolean(loadNext);
  useLayoutEffect(() => { next.current = loadNext; }, [loadNext]);
  useLayoutEffect(() => {
    const parentGrid = grid.current;
    if (!parentGrid) return;
    if (items.length <= SMALL_GRID && !canLoad) return;
    const node = parentGrid;
    const scroller = scrollParent(node);
    const target = scroller ?? window;
    let raf = 0, lastTop = scroller?.scrollTop ?? window.scrollY, touchStart = 0, sample: HTMLElement | null = null;
    let layoutDirty = true, pendingLoad = false;
    let cached = { columns: 3, gap: 0, pitch: 0, padTop: 0 };
    const viewport = () => {
      const box = scroller?.getBoundingClientRect();
      const top = box ? box.top + (scroller?.clientTop ?? 0) : 0;
      const bottom = top + (scroller?.clientHeight ?? window.innerHeight);
      return { top: Math.max(0, top), bottom: Math.min(window.innerHeight, bottom) };
    };
    const observer = new ResizeObserver(() => {
      layoutDirty = true;
      schedule();
    });
    function readLayout() {
      const firstTile = node.querySelector<HTMLElement>("[data-grid-index]");
      if (firstTile !== sample) {
        if (sample) observer.unobserve(sample);
        if (firstTile) observer.observe(firstTile);
        sample = firstTile;
      }
      if (!firstTile) return false;
      const css = getComputedStyle(node);
      const columns = css.gridTemplateColumns.trim().split(/\s+/).length || 3;
      const gap = Number.parseFloat(css.rowGap) || 0;
      const padTop = Number.parseFloat(css.paddingTop) || 0;
      const pitch = firstTile.getBoundingClientRect().height + gap;
      if (!(pitch > 0)) return false;
      cached = { columns, gap, pitch, padTop };
      layoutDirty = false;
      return true;
    }
    function measure() {
      raf = 0;
      const bounds = node.getBoundingClientRect();
      if (!bounds.width || !items.length) return;
      if (layoutDirty || !sample || !sample.isConnected || !(cached.pitch > 0)) {
        if (!readLayout()) return;
      }
      const { columns, gap, pitch, padTop } = cached;
      const { top, bottom } = viewport();
      const content = bounds.top + padTop;
      const rows = Math.ceil(items.length / columns);
      const first = Math.max(0, Math.min(rows - 1, Math.floor((top - content) / pitch) - overscan));
      const last = Math.max(first + 1, Math.min(rows, Math.ceil((bottom - content) / pitch) + overscan));
      setWindowing(prev => prev.first === first && prev.last === last && prev.columns === columns && prev.pitch === pitch && prev.gap === gap
        ? prev : { first, last, columns, pitch, gap });
      if (pendingLoad) {
        pendingLoad = false;
        if (next.current && !document.hidden && bounds.bottom >= top - FETCH_AHEAD && bounds.top < bottom && bounds.bottom < bottom + FETCH_AHEAD) {
          next.current();
        }
      }
    }
    function schedule() {
      if (!raf) raf = requestAnimationFrame(measure);
    }
    function maybeLoad() {
      pendingLoad = true;
      schedule();
    }
    function onScroll() {
      if (!next.current) { schedule(); return; }
      const top = scroller?.scrollTop ?? window.scrollY;
      if (top > lastTop + .5) pendingLoad = true;
      lastTop = top;
      schedule();
    }
    function onWheel(event: Event) { if ((event as WheelEvent).deltaY > 0) maybeLoad(); }
    function onTouchStart(event: Event) { touchStart = (event as TouchEvent).touches[0]?.clientY ?? 0; }
    function onTouchEnd(event: Event) { if (touchStart - ((event as TouchEvent).changedTouches[0]?.clientY ?? touchStart) > 20) maybeLoad(); }
    function onKey(event: Event) {
      const e = event as KeyboardEvent;
      if (!e.defaultPrevented && ["PageDown", "End", "ArrowDown"].includes(e.key) && !(e.target as HTMLElement)?.closest("input,textarea,[contenteditable=true]")) maybeLoad();
    }
    function onResize() { layoutDirty = true; schedule(); }
    observer.observe(node);
    if (scroller) observer.observe(scroller);
    target.addEventListener("scroll", onScroll, { passive: true });
    target.addEventListener("wheel", onWheel, { passive: true });
    target.addEventListener("touchstart", onTouchStart, { passive: true });
    target.addEventListener("touchend", onTouchEnd, { passive: true });
    target.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize, { passive: true });
    measure();
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      target.removeEventListener("scroll", onScroll);
      target.removeEventListener("wheel", onWheel);
      target.removeEventListener("touchstart", onTouchStart);
      target.removeEventListener("touchend", onTouchEnd);
      target.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [items.length, overscan, canLoad]);

  useLayoutEffect(() => {
    if (pendingFocus === null) return;
    const tile = grid.current?.querySelector<HTMLButtonElement>('[data-grid-index="' + pendingFocus + '"]');
    if (tile) (tile.matches("a,button") ? tile : tile.querySelector<HTMLElement>("button,a"))?.focus();
    setPendingFocus(null);
  }, [pendingFocus]);

  // A focused row stays mounted even during a jump by scrollbar. All other
  // off-screen rows are replaced with fixed-height gaps in the native CSS grid.
  const { columns, pitch, gap } = windowing;
  const count = Math.ceil(items.length / columns);
  const first = items.length <= SMALL_GRID ? 0 : Math.min(windowing.first, Math.max(0, count - 1));
  const last = items.length <= SMALL_GRID ? count : Math.min(Math.max(first + 1, windowing.last), count);
  const focusIndex = pendingFocus ?? (focused === null ? -1 : items.findIndex(item => item.id === focused));
  const focusRow = Math.floor(focusIndex / columns);
  const blocks = [[first, last]];
  if (focusRow >= 0 && focusRow < count && (focusRow < first || focusRow >= last)) blocks.push([focusRow, focusRow + 1]);
  blocks.sort((a, b) => a[0] - b[0]);
  const parts: ReactNode[] = [];
  let previous = 0;
  function spacer(rows: number, position: number) {
    if (pitch && rows > 0) parts.push(<div key={"space-" + position} style={{ gridColumn: "1 / -1", overflowAnchor: "none", pointerEvents: "none", height: rows * pitch - gap }} aria-hidden="true" />);
  }
  for (const [start, end] of blocks) {
    spacer(start - previous, previous);
    const offset = start * columns;
    const slice = items.slice(offset, end * columns);
    for (let i = 0; i < slice.length; i++) {
      const item = slice[i], index = offset + i;
      parts.push(<GridCell key={item.id} item={item} index={index} render={render} />);
    }
    previous = end;
  }
  spacer(count - previous, previous);

  return (
    <div
      ref={grid} className={className} {...attributes}
      onFocusCapture={event => {
        const tile = (event.target as HTMLElement).closest<HTMLElement>("[data-grid-index]");
        if (tile) setFocused(items[Number(tile.dataset.gridIndex)]?.id ?? null);
      }}
      onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null); }}
      onKeyDown={event => {
        if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;
        const index = Number((event.target as HTMLElement).closest<HTMLElement>("[data-grid-index]")?.dataset.gridIndex);
        const adjacent = index + (event.shiftKey ? -1 : 1);
        if (adjacent >= 0 && adjacent < items.length && !event.currentTarget.querySelector('[data-grid-index="' + adjacent + '"]')) {
          event.preventDefault();
          setPendingFocus(adjacent);
        }
      }}
    >{parts}</div>
  );
}
