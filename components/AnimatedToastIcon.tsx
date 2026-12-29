"use client";

import { useCallback, useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import type { AppToastPayload } from "@/lib/client/app-toast";
import { CircleCheckIcon } from "./animated-icons/circle-check";
import { BadgeAlertIcon } from "./animated-icons/badge-alert";
import { BellIcon } from "./animated-icons/bell";
import { CopyIcon } from "./animated-icons/copy";
import { EarthIcon } from "./animated-icons/earth";
import { WifiLowIcon } from "./animated-icons/wifi-low";
import { LaptopMinimalCheckIcon } from "./animated-icons/laptop-minimal-check";
import { LockIcon } from "./animated-icons/lock";
import { DeleteIcon } from "./animated-icons/delete";
import { ShieldCheckIcon, type ShieldCheckIconHandle } from "./ui/animated-shield-check";

const icons = {
  "shield-check": ShieldCheckIcon,
  "shield-alert": BadgeAlertIcon,
  "shield-x": LockIcon,
  globe: EarthIcon,
  "globe-x": WifiLowIcon,
  "laptop-check": LaptopMinimalCheckIcon,
  info: BellIcon,
  copy: CopyIcon,
  success: CircleCheckIcon,
  error: BadgeAlertIcon,
  trash: DeleteIcon,
};

export function AnimatedToastIcon({ icon, type = "info", active = true }: Omit<Pick<AppToastPayload, "icon" | "type">, "icon"> & { icon?: AppToastPayload["icon"] | "success" | "error" | "trash"; active?: boolean }) {
  const handle = useRef<ShieldCheckIconHandle>(null), reduced = useReducedMotion();
  const element = useRef<HTMLSpanElement>(null);
  const stop = useCallback(() => { handle.current?.stopAnimation(); }, []);
  const name = icon ?? type;
  const Icon = icons[name] ?? icons[type] ?? BellIcon;
  useEffect(() => {
    if (!active || reduced) return;
    const node = element.current;
    if (!handle.current || !node) return;
    let cancelled = false, started = false;
    const frame = requestAnimationFrame(() => {
      const controller = handle.current;
      if (!controller || !node.isConnected || node.dataset.toastIcon !== name) return;
      started = true;
      // Play a complete gesture and return to the normal icon. A toast promoted
      // from the stack can play again instead of retaining an invisible run.
      void Promise.resolve(controller.startAnimation()).then(() => {
        if (!cancelled && node.isConnected && node.dataset.toastIcon === name) stop();
      });
    });
    return () => {
      cancelled = true; cancelAnimationFrame(frame);
      if (started && node.isConnected && node.dataset.toastIcon === name) stop();
    };
  }, [active, name, reduced, stop]);
  return <span ref={element} aria-hidden data-toast-icon={name} className="pointer-events-none inline-flex shrink-0 items-center justify-center"><Icon key={name} ref={handle} size={18} /></span>;
}
