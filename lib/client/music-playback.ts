import { useSyncExternalStore } from "react";

export type MusicPlaybackState = {
  messageId?: string;
  url: string;
  label: string;
  title: string;
  author: string;
  coverUrl: string;
  playing: boolean;
  visible: boolean;
  durationMs: number;
  positionMs: number;
};

const IDLE: MusicPlaybackState = {
  url: "", label: "", title: "", author: "", coverUrl: "",
  playing: false, visible: false, durationMs: 0, positionMs: 0,
};
let state = IDLE;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function publishMusicState(next: MusicPlaybackState) {
  state = next;
  listeners.forEach(listener => listener());
  window.dispatchEvent(new CustomEvent("eclipse:music-state", { detail: next }));
}

/** A newly opened profile receives the current position without waiting for a media event. */
export function useMusicPlayback(url: string) {
  return useSyncExternalStore(subscribe, () => state.visible && state.url === url ? state : IDLE, () => IDLE);
}
