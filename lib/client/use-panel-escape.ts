"use client";

import { useEffect } from "react";
import { useStableEvent } from "./use-stable-event";

/** Only dismiss the top-level pane, never its covered profile or a nested dialog. */
export function usePanelEscape(enabled: boolean, onDismiss: () => void, coveredBy?: string) {
  const dismiss = useStableEvent(onDismiss);
  useEffect(() => {
    if (!enabled) return;
    const handle = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.repeat) return;
      if (coveredBy && document.querySelector(coveredBy)) return;
      const dialog = document.querySelector('[role="dialog"][aria-modal="true"], [role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]');
      if (dialog && getComputedStyle(dialog).visibility !== "hidden" && dialog.getClientRects().length > 0) return;
      event.preventDefault();
      dismiss();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [coveredBy, dismiss, enabled]);
}
