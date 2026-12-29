"use client";

import { useSettingsHistory } from "@/lib/client/use-settings-history";
import { useCallback, useEffect, useMemo, useState, type SetStateAction, type UIEvent } from "react";
import type { ProfilePreview, ProfileTab, SelfProfile } from "../../types";
import { usePanelDirection } from "@/lib/client/use-panel-direction";

type ProfileSubview = "qrcode" | "contact_editor" | "secret_chat" | null;

export function isOwnProfileLink(profile: SelfProfile | null, link: string) {
  const clean = (key: string) => key.trim().replace(/^@+/, "").toLowerCase();
  const target = clean(link);
  return Boolean(target && profile && [profile.link, ...(profile.secondaryLinks ?? [])].some(value => clean(value) === target));
}

/** Ownership and selected chat are part of the lifetime, not a restorable foreign snapshot. */
export function useOwnProfileSurface(ownerId: string | undefined, selfProfile: SelfProfile | null, chatLink: string | null, covered: boolean) {
  const scopeKey = JSON.stringify([ownerId ?? null, chatLink]);
  const [openedScope, setOpenedScope] = useState<string | null>(null);
  const [tab, setTab] = useState<ProfileTab>("gifts");
  const [subView, setSubView] = useState<ProfileSubview>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [collectibleUsername, setCollectibleUsername] = useState<string | null>(null);
  const open = Boolean(ownerId && selfProfile?.id === ownerId && openedScope === scopeKey);
  const profile = useMemo<ProfilePreview | null>(() => open && selfProfile ? {
    ...selfProfile,
    description: selfProfile.description ?? null,
    createdAt: "",
  } : null, [open, selfProfile]);
  const openSurface = useCallback(() => {
    if (!ownerId || selfProfile?.id !== ownerId || open) return;
    setTab("gifts");
    setSubView(null);
    setScrollTop(0);
    setCollectibleUsername(null);
    setOpenedScope(scopeKey);
  }, [ownerId, selfProfile?.id, open, scopeKey]);
  const closeSurface = useCallback(() => setOpenedScope(null), []);
  useSettingsHistory("profile", open ? 1 + Number(!!subView) + Number(!!collectibleUsername) : 0, () => {
    if (collectibleUsername) setCollectibleUsername(null);
    else if (subView) setSubView(null);
    else closeSurface();
  });
  const setOpen = useCallback((update: SetStateAction<boolean>) => {
    if (typeof update === "function" ? update(open) : update) openSurface();
    else closeSurface();
  }, [open, openSurface, closeSurface]);
  const handleScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    setScrollTop(event.currentTarget.scrollTop > 140 ? 141 : 0);
  }, []);
  const direction = usePanelDirection(subView === null ? 0 : 1, subView);

  useEffect(() => {
    if (!ownerId || (openedScope && openedScope !== scopeKey)) setOpenedScope(null);
  }, [openedScope, ownerId, scopeKey]);
  useEffect(() => {
    if (!open || covered || collectibleUsername) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.repeat) return;
      const dialog = document.querySelector('[role="dialog"][aria-modal="true"], [role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]');
      if (dialog && getComputedStyle(dialog).visibility !== "hidden" && dialog.getClientRects().length > 0) return;
      // The covered details pane deliberately stays mounted, so its bubble listener still exists.
      event.preventDefault();
      if (subView) setSubView(null);
      else closeSurface();
    }
    window.addEventListener("keydown", dismiss, true);
    return () => window.removeEventListener("keydown", dismiss, true);
  }, [open, covered, collectibleUsername, subView, closeSurface]);

  return { scopeKey, open, profile, openSurface, closeSurface, setOpen, subView, setSubView, tab, setTab, scrollTop, handleScroll, direction, collectibleUsername: open ? collectibleUsername : null, setCollectibleUsername };
}
export type OwnProfileSurfaceModel = ReturnType<typeof useOwnProfileSurface>;
