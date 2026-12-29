"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "./http";

const listeners = new Map<string, Set<(played: boolean) => void>>();
const checked = new Map<string, boolean>();
const pending = new Set<string>();
const checking = new Set<string>();
const saving = new Set<string>();
const localListeners = new Map<string, Set<() => void>>();
let timer: ReturnType<typeof setTimeout> | undefined;
const key = (viewer: string, id: string) => viewer + "/" + id;

function publish(k: string, played: boolean) {
  if (checked.get(k) || checked.get(k) === played) return;
  if (checked.size >= 2000) checked.delete(checked.keys().next().value!);
  checked.set(k, played);
  listeners.get(k)?.forEach(listener => listener(played));
}

export function mediaPlayed(viewer: string, id: string) {
  publish(key(viewer, id), true);
}

function schedule(k: string) {
  if (checking.has(k)) return;
  pending.add(k);
  timer ??= setTimeout(flush, 75);
}

function flush() {
  timer = undefined;
  const keys = [...pending].filter(k => listeners.has(k) && !checked.get(k));
  pending.clear();
  for (let i = 0; i < keys.length; i += 80) {
    const batch = keys.slice(i, i + 80);
    batch.forEach(k => checking.add(k));
    const ids = batch.map(k => k.slice(k.indexOf("/") + 1));
    void apiRequest<{ ids: string[] }>("/api/media-playback", {
      method: "POST", body: JSON.stringify({ ids }),
    }).then(data => {
      const played = new Set(data.ids);
      batch.forEach((k, j) => publish(k, played.has(ids[j])));
    }).catch(() => undefined).finally(() => batch.forEach(k => checking.delete(k)));
  }
}

export function refreshMediaPlayback() {
  for (const k of listeners.keys()) if (!checked.get(k)) schedule(k);
}

export function reportPlayback(id: string) {
  localListeners.get(id)?.forEach(started => started());
  if (!id || saving.has(id)) return;
  saving.add(id);
  void apiRequest<{ playedBy?: string }>("/api/media-playback", { method: "POST", body: JSON.stringify({ played: id }) })
    .then(({ playedBy }) => {
      if (playedBy) mediaPlayed(playedBy, id);
    }).catch(() => undefined).finally(() => saving.delete(id));
}

export function useUnplayed(viewer: string, id: string, localPlaybackCounts: boolean) {
  const k = key(viewer, id);
  const [value, setValue] = useState(() => ({ k, played: checked.get(k) }));
  useEffect(() => {
    if (!viewer || !id) return;
    if (!listeners.size) window.addEventListener("focus", refreshMediaPlayback);
    const group = listeners.get(k) ?? new Set();
    listeners.set(k, group);
    const onChange = (played: boolean) => setValue(prev =>
      prev.k === k && Boolean(prev.played) === played ? prev : { k, played });
    group.add(onChange);
    // Only the recipient (or Saved Messages) can clear the dot locally.
    const started = () => mediaPlayed(viewer, id);
    const local = localListeners.get(id) ?? new Set<() => void>();
    if (localPlaybackCounts) {
      local.add(started);
      localListeners.set(id, local);
    }
    const cached = checked.get(k);
    if (cached !== undefined) onChange(cached);
    if (!cached) schedule(k);
    return () => {
      if (local.delete(started) && !local.size) localListeners.delete(id);
      group.delete(onChange);
      if (!group.size) listeners.delete(k);
      if (!listeners.size) window.removeEventListener("focus", refreshMediaPlayback);
    };
  }, [viewer, id, k, localPlaybackCounts]);
  // A missing receipt is not evidence that the media has been played.
  return Boolean(viewer && id) && (value.k === k ? value.played : checked.get(k)) !== true;
}
