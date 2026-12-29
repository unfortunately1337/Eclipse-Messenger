"use client";

import { motion, useAnimation, useReducedMotion } from "framer-motion";
import type { HTMLAttributes } from "react";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from "react";

import { cn } from "@/lib/utils";

export interface HourglassIconHandle {
  startAnimation: () => void;
  stopAnimation: () => void;
}

interface HourglassIconProps extends HTMLAttributes<HTMLDivElement> {
  size?: number;
}

const HourglassIcon = forwardRef<HourglassIconHandle, HourglassIconProps>(
  ({ onMouseEnter, onMouseLeave, className, size = 28, ...props }, ref) => {
    const controls = useAnimation();
    const isControlledRef = useRef(false);
    const angleRef = useRef(0);

    useImperativeHandle(ref, () => {
      isControlledRef.current = true;
      return {
        startAnimation: () => {
          angleRef.current += 180;
          void controls.start({ rotate: angleRef.current });
        },
        stopAnimation: () => {
          angleRef.current = 0;
          void controls.start({ rotate: 0 });
        },
      };
    });

    const handleMouseEnter = useCallback(
      (e: React.MouseEvent<HTMLDivElement>) => {
        if (isControlledRef.current) {
          onMouseEnter?.(e);
        } else {
          void controls.start({ rotate: 180 });
        }
      },
      [controls, onMouseEnter],
    );

    const handleMouseLeave = useCallback(
      (e: React.MouseEvent<HTMLDivElement>) => {
        if (isControlledRef.current) {
          onMouseLeave?.(e);
        } else {
          void controls.start({ rotate: 0 });
        }
      },
      [controls, onMouseLeave],
    );

    return (
      <div
        className={cn(className)}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        {...props}
      >
        <svg
          fill="none"
          height={size}
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          viewBox="0 0 24 24"
          width={size}
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <motion.g
            animate={controls}
            initial={{ rotate: 0 }}
            style={{
              transformOrigin: "12px 12px",
              transformBox: "view-box",
            }}
            transition={{
              type: "spring",
              stiffness: 100,
              damping: 15,
              mass: 1,
            }}
          >
            <path d="M5 22h14" />
            <path d="M5 2h14" />
            <path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22" />
            <path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2" />
          </motion.g>
        </svg>
      </div>
    );
  },
);

HourglassIcon.displayName = "HourglassIcon";

export { HourglassIcon };

const dots = [[19, 5], [19, 12], [12, 5], [19, 19], [12, 12], [5, 5], [12, 19], [5, 12], [5, 19]];
const ICON_SIZE = 56;

export function SecretSetupIcon({ step }: { step: "lifetime" | "codeword" }) {
  const hourglassRef = useRef<HourglassIconHandle>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (step !== "lifetime" || reduced) return;
    const first = window.setTimeout(() => {
      hourglassRef.current?.startAnimation();
    }, 120);
    const loop = window.setInterval(() => {
      hourglassRef.current?.startAnimation();
    }, 1800);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(loop);
    };
  }, [reduced, step]);

  if (step === "lifetime") {
    return (
      <HourglassIcon
        ref={hourglassRef}
        size={ICON_SIZE}
        className="grid place-items-center"
        aria-hidden="true"
      />
    );
  }

  return (
    <motion.svg
      width={ICON_SIZE}
      height={ICON_SIZE}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {dots.map(([cx, cy], index) => (
        <motion.circle
          key={index}
          cx={cx}
          cy={cy}
          r={1.15}
          initial={{ opacity: 1 }}
          animate={reduced ? { opacity: 1 } : { opacity: [1, 0.25, 0.25, 1] }}
          transition={
            reduced
              ? { duration: 0 }
              : { delay: index * 0.08, duration: 1.1, times: [0, 0.2, 0.78, 1], repeat: Infinity, repeatDelay: 0.7 }
          }
        />
      ))}
    </motion.svg>
  );
}
