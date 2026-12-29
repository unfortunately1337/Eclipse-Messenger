"use client";

// Adapted from lucide-animated (MIT). See ./LICENSE and ./README.md.
import { motion, useAnimation } from "framer-motion";
import type { HTMLAttributes } from "react";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from "react";
import { cn } from "@/lib/utils";

export interface WifiLowIconHandle {
  startAnimation: () => void;
  stopAnimation: () => void;
}
interface WifiLowIconProps extends HTMLAttributes<HTMLDivElement> { size?: number; }
const WIFI_LEVELS = [
  { d: "M12 20h.01", delay: 0 },
  { d: "M8.5 16.429a5 5 0 0 1 7 0", delay: 0.1 },
  { d: "M5 12.859a10 10 0 0 1 14 0", delay: 0.2 },
  { d: "M2 8.82a15 15 0 0 1 20 0", delay: 0.3 },
];

const WifiLowIcon = forwardRef<WifiLowIconHandle, WifiLowIconProps>(
  ({ onMouseEnter, onMouseLeave, className, size = 28, ...props }, ref) => {
    const controls = useAnimation();
    const controlled = useRef(false), mounted = useRef(false), generation = useRef<symbol | null>(null);
    useEffect(() => {
      mounted.current = true;
      return () => { mounted.current = false; generation.current = null; };
    }, []);
    const play = useCallback(async () => {
      const run = Symbol();
      generation.current = run;
      await controls.start("fadeOut");
      if (mounted.current && run === generation.current) await controls.start("fadeIn");
    }, [controls]);
    const stop = useCallback(() => {
      generation.current = null;
      if (mounted.current) void controls.start("fadeIn");
    }, [controls]);
    useImperativeHandle(ref, () => {
      controlled.current = true;
      return { startAnimation: play, stopAnimation: stop };
    }, [play, stop]);
    return <div className={cn(className)} onMouseEnter={event => {
      if (controlled.current) onMouseEnter?.(event);
      else void play();
    }} onMouseLeave={event => { stop(); onMouseLeave?.(event); }} {...props}>
      <svg fill="none" height={size} width={size} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
        {WIFI_LEVELS.map((level, index) => <motion.path key={level.d} d={level.d} animate={controls} initial={{ opacity: 1 }} variants={{
          fadeOut: { opacity: index === 0 ? 1 : 0, transition: { duration: 0.2 } },
          fadeIn: { opacity: 1, transition: { type: "spring", stiffness: 300, damping: 20, delay: level.delay } },
        }} />)}
      </svg>
    </div>;
  }
);
WifiLowIcon.displayName = "WifiLowIcon";
export { WifiLowIcon };
