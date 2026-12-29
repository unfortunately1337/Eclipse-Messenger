"use client";

import { useCallback, useEffect, useRef, type FocusEvent, type PointerEvent } from "react";
import { prefetchProfileSurface, type ProfileSurfaceKind } from "../views/profile-surface-loaders";

const INTENT_DELAY_MS = 85;

export function useProfileSurfaceIntent(kind: ProfileSurfaceKind, desktop: boolean, enabled: boolean, targetKey?: string | null) {
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = useCallback(() => {
    if (pending.current !== null) clearTimeout(pending.current);
    pending.current = null;
  }, []);
  // Cancel a dwell if React swaps the chat or the control during a gesture.
  useEffect(() => cancel, [cancel, kind, desktop, enabled, targetKey]);
  if (!enabled || !targetKey) return undefined;
  const prepare = () => {
    cancel();
    prefetchProfileSurface(kind, desktop);
  };
  const relevant = (event: PointerEvent<HTMLElement>) => !(event.target instanceof Element) ||
    event.target.closest("button, a, [role=button]") === event.currentTarget;
  return {
    onPointerEnter(event: PointerEvent<HTMLElement>) {
      if (event.pointerType !== "mouse" || !relevant(event)) return;
      cancel();
      const element = event.currentTarget;
      pending.current = setTimeout(() => {
        pending.current = null;
        if (element.isConnected) prefetchProfileSurface(kind, desktop);
      }, INTENT_DELAY_MS);
    },
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.button === 0 && relevant(event)) prepare();
    },
    onFocus(event: FocusEvent<HTMLElement>) {
      if (event.target === event.currentTarget) prepare();
    },
  };
}
