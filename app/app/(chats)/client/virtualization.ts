"use client";

import { dateLocale } from "@/lib/i18n/translate";
import { MESSAGE_ROW_GAP } from "./config";

export function clampVirtualRange(
  total: number,
  start: number,
  end: number,
  overscan: number,
) {
  if (total <= 0) return { start: 0, end: -1 };
  const clampedStart = Math.max(0, start - overscan);
  const clampedEnd = Math.min(total - 1, end + overscan);
  return { start: clampedStart, end: clampedEnd };
}

export function findStartIndex(offsets: number[], sizes: number[], scrollTop: number) {
  let low = 0;
  let high = offsets.length - 1;
  // After a deletion/resize the viewport may briefly be beyond the last row.
  // Starting at zero there would expand the rendered window to the full history.
  let answer = Math.max(0, offsets.length - 1);

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const rowEnd = offsets[mid] + sizes[mid] + MESSAGE_ROW_GAP;
    if (rowEnd > scrollTop) {
      answer = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  return answer;
}

export function messageVirtualRange(offsets: number[], sizes: number[], scrollTop: number, viewportHeight: number,
  contentTop: number, overscan: number) {
  if (!offsets.length || viewportHeight <= 0) return { start: 0, end: -1 };
  const last = offsets.length - 1;
  const relativeTop = Math.max(0, scrollTop - contentTop);
  const relativeBottom = Math.max(relativeTop, scrollTop + viewportHeight - contentTop);
  const visibleStart = findStartIndex(offsets, sizes, relativeTop);
  const visibleEnd = findStartIndex(offsets, sizes, relativeBottom);
  // Don't stack a fixed row buffer on top of a pixel buffer. Four screens of
  // tall cards cost much more to mount than the same count of text rows.
  const distance = Math.min(560, Math.max(320, viewportHeight / 2));
  const pixelStart = findStartIndex(offsets, sizes, Math.max(0, relativeTop - distance));
  const pixelEnd = findStartIndex(offsets, sizes, relativeBottom + distance);
  return {
    start: Math.max(0, visibleStart - overscan, Math.min(visibleStart - 1, pixelStart)),
    end: Math.min(last, visibleEnd + overscan, Math.max(visibleEnd + 1, pixelEnd)),
  };
}

export function historyPrefetchDistance(viewportHeight: number) {
  return Math.min(960, Math.max(480, viewportHeight));
}

export const formatSearchCount = (value: string | number | null | undefined, one: string, few: string, many: string) => {
  const count = Math.max(0, Number(value) || 0);
  const mod10 = count % 10;
  const mod100 = count % 100;
  const label = dateLocale() === "en-US" ? count === 1 ? one : many : mod10 === 1 && mod100 !== 11 ? one : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? few : many;
  return `${count} ${label}`;
};
