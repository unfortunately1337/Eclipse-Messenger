import { useLayoutEffect, useState, useSyncExternalStore } from "react";

import { updateLiveBackgroundSettings } from "@/lib/client/live-background";

const ECONOMY_EVENT = "eclipse:data-saver-change";
function subscribe(notify: () => void) {
  window.addEventListener(ECONOMY_EVENT, notify);
  return () => window.removeEventListener(ECONOMY_EVENT, notify);
}
const snapshot = () => typeof document !== "undefined" && document.documentElement.dataset.economy === "true";
export function useDataSaverEnabled() { return useSyncExternalStore(subscribe, snapshot, () => false); }

export function useDataSaver(owner: string | null) {
  const key = owner ? "eclipse:settings:data-saver:" + owner : "";
  const [enabled, setEnabled] = useState(false);
  useLayoutEffect(() => {
    const root = document.documentElement;
    let saved = false;
    try { saved = !!key && localStorage.getItem(key) === "true"; } catch {}
    setEnabled(saved);
    root.dataset.economy = String(saved);
    window.dispatchEvent(new Event(ECONOMY_EVENT));
    return () => { delete root.dataset.economy; window.dispatchEvent(new Event(ECONOMY_EVENT)); };
  }, [key]);
  function change(value: boolean) {
    if (!key) return;
    try { localStorage.setItem(key, String(value)); } catch {}
    document.documentElement.dataset.economy = String(value);
    window.dispatchEvent(new Event(ECONOMY_EVENT));
    if (value) updateLiveBackgroundSettings({ transparentVisual: false, glassMessages: false });
    setEnabled(value);
  }
  return { enabled, change };
}
