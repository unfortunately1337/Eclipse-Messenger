"use client";

import { type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

/** Keep media visible while uploading, then dissolve into the replacement. */
export function MediaUploadTransition({ src, busy = false, className, children }: {
  src?: string | null; busy?: boolean; className?: string; children: ReactNode;
}) {
  const reduced = useReducedMotion();
  return <motion.div aria-busy={busy} className={cn("relative isolate overflow-hidden", className)}
    animate={{ filter: busy ? "blur(4px)" : "blur(0px)", opacity: busy ? .7 : 1 }}
    transition={{ duration: reduced ? 0 : .3, ease: [.22, 1, .36, 1] }}>
    <AnimatePresence initial={false}>
      <motion.div key={src || "empty"} className="absolute inset-0 size-full"
        initial={{ opacity: 0, scale: reduced ? 1 : 1.035, filter: reduced ? "none" : "blur(4px)" }}
        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }} exit={{ opacity: 0 }}
        transition={{ duration: reduced ? 0 : .35, ease: [.22, 1, .36, 1] }}>
        {children}
      </motion.div>
    </AnimatePresence>
  </motion.div>;
}
