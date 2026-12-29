"use client";

import { useSyncExternalStore } from "react";
import { MdDelete } from "react-icons/md";
import { ConfirmationSheet } from "@/components/ui/confirmation-sheet";
import { dismissAppToast, showAppToast } from "@/lib/client/app-toast";

export type DeleteConfirmExtraAction = {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
};

export type DeleteConfirmRequest = {
  title: string;
  description?: string;
  actionLabel: string;
  onAction: () => void;
  extraActions?: DeleteConfirmExtraAction[];
  cancelLabel?: string;
  zIndex?: number;
};

type StoreSnapshot = {
  open: boolean;
  request: DeleteConfirmRequest | null;
};

let snapshot: StoreSnapshot = { open: false, request: null };
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return snapshot;
}

const serverSnapshot: StoreSnapshot = { open: false, request: null };

let closeClearTimer: ReturnType<typeof setTimeout> | null = null;

export function requestDeleteConfirm(request: DeleteConfirmRequest) {
  if (closeClearTimer) {
    clearTimeout(closeClearTimer);
    closeClearTimer = null;
  }
  snapshot = { open: true, request };
  emit();
}

export function closeDeleteConfirm() {
  if (!snapshot.open) return;
  snapshot = { ...snapshot, open: false };
  emit();
  if (closeClearTimer) clearTimeout(closeClearTimer);
  closeClearTimer = setTimeout(() => {
    closeClearTimer = null;
    if (!snapshot.open && snapshot.request !== null) {
      snapshot = { open: false, request: null };
      emit();
    }
  }, 280);
}

export function useDeleteConfirm() {
  return useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot);
}

export function DeleteConfirmHost({ backdropClassName }: { backdropClassName?: string }) {
  const { open, request } = useDeleteConfirm();
  return (
    <ConfirmationSheet
      open={open && Boolean(request)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) closeDeleteConfirm();
      }}
      title={request?.title ?? ""}
      description={request?.description}
      actionLabel={request?.actionLabel ?? ""}
      actionIcon={MdDelete}
      onAction={() => {
        const handler = request?.onAction;
        closeDeleteConfirm();
        handler?.();
      }}
      extraActions={request?.extraActions?.map((extra) => ({
        label: extra.label,
        disabled: extra.disabled,
        className: extra.className,
        onClick: () => {
          closeDeleteConfirm();
          extra.onClick();
        },
      }))}
      cancelLabel={request?.cancelLabel}
      backdropClassName={backdropClassName}
      zIndex={request?.zIndex ?? 150}
    />
  );
}

export type UndoDeleteEntryInput = {
  key: string;
  title: string;
  durationMs?: number;
  onCommit: () => Promise<void> | void;
  onUndo: () => void;
};

type ActiveUndoEntry = {
  id: string;
  key: string;
  timer: ReturnType<typeof setTimeout>;
  onCommit: () => Promise<void> | void;
  onUndo: () => void;
  settled: boolean;
};

let activeUndoEntry: ActiveUndoEntry | null = null;
let pageHideAttached = false;

function handlePageHide() {
  flushPendingUndoDeletes();
}

function ensurePageHideListener() {
  if (typeof window === "undefined" || pageHideAttached) return;
  pageHideAttached = true;
  window.addEventListener("pagehide", handlePageHide);
}

export function flushPendingUndoDeletes() {
  const entry = activeUndoEntry;
  if (!entry || entry.settled) return;
  entry.settled = true;
  activeUndoEntry = null;
  clearTimeout(entry.timer);
  dismissAppToast(entry.id);
  // Invoke synchronously so pagehide/unload dispatches keepalive DELETE before teardown.
  try {
    void Promise.resolve(entry.onCommit()).catch(() => {});
  } catch {
    // Keep unloading resilient if a synchronous handler throws.
  }
}

export function cancelPendingUndoDeleteForTest() {
  const entry = activeUndoEntry;
  if (!entry) return;
  entry.settled = true;
  activeUndoEntry = null;
  clearTimeout(entry.timer);
  dismissAppToast(entry.id);
}

export function animateRestoredElements(selectors: string[]) {
  if (typeof window === "undefined" || typeof document === "undefined" || selectors.length === 0) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      for (const selector of selectors) {
        const element = document.querySelector<HTMLElement>(selector);
        if (!element || typeof element.animate !== "function") continue;
        element.animate(
          [
            { opacity: 0, transform: "translateY(10px) scale(0.97)" },
            { opacity: 1, transform: "translateY(0) scale(1)" },
          ],
          {
            duration: 320,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          },
        );
      }
    });
  });
}

export function scheduleUndoDelete({
  key,
  title,
  durationMs = 5000,
  onCommit,
  onUndo,
}: UndoDeleteEntryInput) {
  // Commit any prior pending delete before starting a new 5-second undo window.
  flushPendingUndoDeletes();
  ensurePageHideListener();

  const id = `undo-delete:${key}:${Date.now()}`;
  const entry: ActiveUndoEntry = {
    id,
    key,
    timer: setTimeout(() => {
      if (entry.settled) return;
      entry.settled = true;
      if (activeUndoEntry === entry) activeUndoEntry = null;
      void Promise.resolve(entry.onCommit());
    }, durationMs),
    onCommit,
    onUndo,
    settled: false,
  };
  activeUndoEntry = entry;

  showAppToast({
    id,
    type: "info",
    icon: "trash",
    title,
    durationMs,
    countdownMs: durationMs,
    actions: [
      {
        label: "Отмена",
        onClick: () => {
          if (entry.settled) return;
          entry.settled = true;
          clearTimeout(entry.timer);
          if (activeUndoEntry === entry) activeUndoEntry = null;
          entry.onUndo();
        },
      },
    ],
  });
}
