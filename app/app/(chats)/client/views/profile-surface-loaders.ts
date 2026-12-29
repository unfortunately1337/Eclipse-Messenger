"use client";

import { createElement, lazy, type ComponentType, type ComponentProps } from "react";

export type ProfileSurfaceKind = "direct" | "group" | "channel";

function profileSurface<T extends ComponentType<any>>(importSurface: () => Promise<{ default: T }>) {
  let ready: T | undefined;
  let loaded: Promise<{ default: T }> | undefined;
  const load = () => {
    // Intent and the actual open use the same chunk promise.
    return loaded ??= importSurface().then(module => { ready = module.default; return module; }).catch(error => {
      // A failed hint should not prevent a later real open from trying again.
      loaded = undefined;
      throw error;
    });
  };
  const LazyView = lazy(load);
  // A fulfilled import can render synchronously, including the first time React sees this view.
  function View(props: ComponentProps<T>) {
    return createElement((ready ?? LazyView) as ComponentType<any>, props);
  }
  return { View, preload: () => { void load().catch(() => undefined); } };
}

const desktop = profileSurface(() => import("../DesktopDetailsPanel").then(mod => ({ default: mod.DesktopDetailsPanel })));
const person = profileSurface(() => import("../MobileUserProfile").then(mod => ({ default: mod.MobileUserProfile })));
const channel = profileSurface(() => import("../MobileChannelProfile").then(mod => ({ default: mod.MobileChannelProfile })));
const group = profileSurface(() => import("../MobileGroupProfile").then(mod => ({ default: mod.MobileGroupProfile })));

export const DesktopDetailsPanel = desktop.View;
export const MobileUserProfile = person.View;
export const MobileChannelProfile = channel.View;
export const MobileGroupProfile = group.View;

export function prefetchProfileSurface(kind: ProfileSurfaceKind, isDesktop: boolean) {
  const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (net?.saveData || net?.effectiveType === "2g" || net?.effectiveType === "slow-2g") return;
  // Do not fetch any profile, wallet or private data. Import exactly one view.
  (isDesktop ? desktop : kind === "channel" ? channel : kind === "group" ? group : person).preload();
}
