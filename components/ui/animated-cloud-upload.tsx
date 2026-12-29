"use client";

// CloudUpload from lucide-animated (MIT); license: ../animated-icons/LICENSE.
import { motion, useAnimation, useReducedMotion, type Variants } from "framer-motion";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, type HTMLAttributes, type MouseEvent } from "react";
import { cn } from "@/lib/utils";

export interface CloudUploadIconHandle { startAnimation: () => void; stopAnimation: () => void }
interface CloudUploadIconProps extends HTMLAttributes<HTMLDivElement> { size?: number; animateOnMount?: boolean }
const CLOUD_VARIANTS: Variants = { initial: { y: -2 }, active: { y: 0 } };

export const CloudUploadIcon = forwardRef<CloudUploadIconHandle, CloudUploadIconProps>(function CloudUploadIcon({ onMouseEnter, onMouseLeave, className, size = 28, animateOnMount = false, ...props }, ref) {
  const controls = useAnimation(), reduced = useReducedMotion(), controlled = useRef(false);
  const start = useCallback(() => { if (!reduced) void controls.start("initial"); }, [controls, reduced]);
  const stop = useCallback(() => { if (reduced) controls.set("active"); else void controls.start("active"); }, [controls, reduced]);
  useImperativeHandle(ref, () => { controlled.current = true; return { startAnimation: start, stopAnimation: stop }; }, [start, stop]);
  useEffect(() => {
    if (!animateOnMount || reduced) return;
    let cancelled = false;
    void controls.start("initial").then(() => { if (!cancelled) void controls.start("active"); });
    return () => { cancelled = true; };
  }, [animateOnMount, controls, reduced]);
  const enter = (event: MouseEvent<HTMLDivElement>) => { if (!controlled.current) start(); onMouseEnter?.(event); };
  const leave = (event: MouseEvent<HTMLDivElement>) => { if (!controlled.current) stop(); onMouseLeave?.(event); };
  return <div data-cloud-upload-icon className={cn("inline-flex shrink-0", className)} onMouseEnter={enter} onMouseLeave={leave} {...props}>
    <svg aria-hidden fill="none" height={size} width={size} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M4.2 15.1A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.2" />
      <motion.g initial="active" animate={controls} variants={CLOUD_VARIANTS} transition={{ duration: reduced ? 0 : .3, ease: [.68, -.6, .32, 1.6] }}>
        <path d="M12 13v8" /><path d="m8 17 4-4 4 4" />
      </motion.g>
    </svg>
  </div>;
});
