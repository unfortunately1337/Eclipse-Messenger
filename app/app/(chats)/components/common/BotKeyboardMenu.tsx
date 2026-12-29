"use client";

import type { ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

export function BotKeyboardMenu({ id, open, children }: { id: string; open: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  return <AnimatePresence mode="popLayout">
    {open && <motion.div
      id={id}
      data-bot-keyboard-panel
      className="w-full overflow-clip"
      initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: reduced ? 0 : 0.24, ease: "easeOut" } }}
      exit={{ opacity: 0, pointerEvents: "none", transition: { duration: reduced ? 0 : 0.16, ease: "easeIn" } }}
    >{children}</motion.div>}
  </AnimatePresence>;
}
