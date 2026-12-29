"use client";

// ShieldCheck from lucide-animated (MIT); license: ../animated-icons/LICENSE.

import { motion, useAnimation, useReducedMotion, type Variants } from "framer-motion";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, type HTMLAttributes, type MouseEvent } from "react";
import { cn } from "@/lib/utils";

export interface ShieldCheckIconHandle { startAnimation: () => void; stopAnimation: () => void }
interface ShieldCheckIconProps extends HTMLAttributes<HTMLDivElement> { size?: number; animateOnMount?: boolean }
const PATH_VARIANTS: Variants = {
  normal: { opacity: 1, pathLength: 1, scale: 1, transition: { duration: .3, opacity: { duration: .1 } } },
  animate: { opacity: [0, 1], pathLength: [0, 1], scale: [.5, 1], transition: { duration: .4, opacity: { duration: .1 } } },
};

export const ShieldCheckIcon = forwardRef<ShieldCheckIconHandle, ShieldCheckIconProps>(function ShieldCheckIcon({ onMouseEnter, onMouseLeave, className, size = 28, animateOnMount = false, ...props }, ref) {
  const controls = useAnimation(), reduced = useReducedMotion(), controlled = useRef(false);
  const start = useCallback(() => reduced ? Promise.resolve() : controls.start("animate"), [controls, reduced]);
  const stop = useCallback(() => { if (reduced) controls.set("normal"); else void controls.start("normal"); }, [controls, reduced]);
  useImperativeHandle(ref, () => { controlled.current = true; return { startAnimation: start, stopAnimation: stop }; }, [start, stop]);
  useEffect(() => { if (animateOnMount) start(); }, [animateOnMount, start]);
  const enter = (event: MouseEvent<HTMLDivElement>) => { if (!controlled.current) start(); onMouseEnter?.(event); };
  const leave = (event: MouseEvent<HTMLDivElement>) => { if (!controlled.current) stop(); onMouseLeave?.(event); };
  return <div className={cn("inline-flex shrink-0", className)} onMouseEnter={enter} onMouseLeave={leave} {...props}>
    <svg aria-hidden fill="none" height={size} width={size} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <motion.path animate={controls} d="m9 12 2 2 4-4" initial="normal" variants={PATH_VARIANTS} />
    </svg>
  </div>;
});
