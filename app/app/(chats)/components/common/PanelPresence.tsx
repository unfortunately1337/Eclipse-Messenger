"use client";

import { motion, useIsPresent, type HTMLMotionProps } from "framer-motion";

/** Leave paint in place for Motion, but withdraw input as soon as the pane closes. */
export function PanelPresenceFrame({ inert, "aria-hidden": ariaHidden, onAnimationComplete, ...props }: HTMLMotionProps<"div">) {
  const present = useIsPresent();
  return <motion.div {...props} inert={!present || inert} aria-hidden={!present || ariaHidden}
    onAnimationComplete={present ? onAnimationComplete : undefined} />;
}

export function PanelPresenceScrim({ inert, "aria-hidden": ariaHidden, ...props }: HTMLMotionProps<"button">) {
  const present = useIsPresent();
  return <motion.button {...props} inert={!present || inert} aria-hidden={!present || ariaHidden} />;
}
