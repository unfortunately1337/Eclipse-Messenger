import { useSyncExternalStore } from "react";

export type VoiceTrack = {
  id: string;
  src: string;
  author: string;
  durationMs: number;
  createdAt: string;
};

export type VoicePlaybackState = {
  id: string;
  src: string;
  playing: boolean;
  visible: boolean;
  positionMs: number;
  durationMs: number;
};

export type VoicePlayRequest = {
  id: string;
  src: string;
  author?: string;
  durationMs?: number;
  seekMs?: number;
};

export const VOICE_PLAY_EVENT = "eclipse:voice-play";
export const VOICE_STATE_EVENT = "eclipse:voice-state";
const IDLE: VoicePlaybackState = { id: "", src: "", playing: false, visible: false, positionMs: 0, durationMs: 0 };
let state = IDLE;
let playlist: VoiceTrack[] = [];
const listeners = new Set<() => void>();

function localDay(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}` : null;
}

/** Snapshot only the selected local calendar day, starting at the selected message. */
export function buildVoiceQueue(tracks: readonly VoiceTrack[], id: string): VoiceTrack[] {
  const sorted = [...tracks].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const index = sorted.findIndex(track => track.id === id);
  const day = index < 0 ? null : localDay(sorted[index].createdAt);
  if (!day) return [];
  return sorted.slice(index).filter(track => track.src && localDay(track.createdAt) === day);
}

export function setVoicePlaylist(tracks: VoiceTrack[]) { playlist = tracks; }
export function getVoiceQueue(id: string) { return buildVoiceQueue(playlist, id); }
export function clearVoicePlaylist() { playlist = []; }
export function removeDeletedVoices(ids: ReadonlySet<string>) {
  playlist = playlist.filter(track => !ids.has(track.id));
}

export function publishVoiceState(next: VoicePlaybackState) {
  state = next;
  listeners.forEach(listener => listener());
  window.dispatchEvent(new CustomEvent(VOICE_STATE_EVENT, { detail: next }));
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const getServerSnapshot = () => IDLE;
export const getVoicePlaybackState = () => state;

/** Inactive bubbles keep the same snapshot, so progress only rerenders the active one. */
export function useVoicePlayback(id: string) {
  return useSyncExternalStore(subscribe, () => state.id === id ? state : IDLE, getServerSnapshot);
}

export function requestVoicePlayback(detail: VoicePlayRequest) {
  window.dispatchEvent(new CustomEvent<VoicePlayRequest>(VOICE_PLAY_EVENT, { detail }));
}
