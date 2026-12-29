import { useLayoutEffect, useState } from "react";

export function useDataSaver(owner: string | null) {
  const key = owner ? "eclipse:settings:data-saver:" + owner : "";
  const [enabled, setEnabled] = useState(false);
  useLayoutEffect(() => {
    const root = document.documentElement;
    let saved = false;
    try { saved = !!key && localStorage.getItem(key) === "true"; } catch {}
    setEnabled(saved);
    root.dataset.economy = String(saved);
    return () => { delete root.dataset.economy; };
  }, [key]);
  function change(value: boolean) {
    if (!key) return;
    try { localStorage.setItem(key, String(value)); } catch {}
    document.documentElement.dataset.economy = String(value);
    setEnabled(value);
  }
  return { enabled, change };
}
