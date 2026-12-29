"use client";

import { forwardRef, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion, type HTMLMotionProps } from "framer-motion";

type Props = Omit<HTMLMotionProps<"div">, "children"> & { children: (revealed: boolean) => ReactNode };

/** Start SVG feedback when the toast is visible, not behind its entrance fade.
 * Only visibility threshold crossings update React; no timer or DOM polling.
 * Forward the DOM ref for AnimatePresence's popLayout mode.
 */
export const ToastMotionFrame = forwardRef<HTMLDivElement, Props>(function ToastMotionFrame({ children, onUpdate, ...props }, ref) {
  const [revealed, setRevealed] = useState(false);
  const seen = useRef(false);
  const reduced = useReducedMotion();
  return <motion.div {...props} ref={ref} data-toast-revealed={revealed || reduced || props.initial === false}
    onUpdate={latest => {
      onUpdate?.(latest);
      const visible = Number(latest.opacity ?? 1) >= .85;
      if (seen.current !== visible) {
        seen.current = visible;
        setRevealed(visible);
      }
    }}>{children(revealed || Boolean(reduced) || props.initial === false)}</motion.div>;
});
