"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import { X } from "lucide-react";

/** Do not bind or import a profile until requested. After its first open keep
 * its animation host alive so a close (or rapid reopen) can finish in place. */
export function DeferredProfileSurface({ open, pending, children }: {
  open: boolean;
  pending: () => ReactNode;
  children: () => ReactNode;
}) {
  const [visited, setVisited] = useState(false);
  useEffect(() => { if (open && !visited) setVisited(true); }, [open, visited]);
  if (!open && !visited) return null;
  return <Suspense fallback={open ? pending() : null}>{children()}</Suspense>;
}

export function ProfileChunkPending({ desktop, own, label, closeLabel, onClose }: {
  desktop?: boolean; own?: boolean; label: string; closeLabel: string; onClose: () => void;
}) {
  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [onClose]);
  // Keep the current screen visible on a cold import. Only slow loads need a cancel control.
  const [delayed, setDelayed] = useState(false);
  useEffect(() => {
    const timeout = setTimeout(() => setDelayed(true), 300);
    return () => clearTimeout(timeout);
  }, []);
  if (!delayed) return null;
  const position = desktop ? (own ? "left-6" : "right-6") : "left-1/2 -translate-x-1/2";
  return <div data-profile-chunk-pending className={`fixed bottom-20 z-[155] flex items-center gap-2 rounded-full bg-zinc-900 px-4 py-2 text-sm text-white shadow-xl ${position}`}>
    <span role="status">{label}</span>
    <button type="button" className="grid size-8 place-items-center" aria-label={closeLabel} onClick={onClose}><X size={18}/></button>
  </div>;
}
