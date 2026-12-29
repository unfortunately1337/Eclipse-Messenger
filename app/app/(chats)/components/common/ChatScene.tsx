"use client";

import { memo, useLayoutEffect, useState, type ReactNode } from "react";
import { motion, useAnimate, useReducedMotion, type HTMLMotionProps } from "framer-motion";
import { NAVIGATION_TRANSITION, NAVIGATION_EXIT_TRANSITION, deferNavigationMedia } from "@/lib/client/panel-motion";
import { RetainedContent } from "./RetainedContent";

function ConversationContent({ children, desktop, sceneKey, reduced }: { children: ReactNode; desktop: boolean; sceneKey?: string | null; reduced: boolean | null }) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  useLayoutEffect(() => {
    const node = scope.current;
    if (!node || !desktop || reduced) return;
    if (sceneKey) deferNavigationMedia();
    node.style.willChange = "opacity";
    const animation = animate(node, { opacity: [0.88, 1] }, { duration: 0.15, ease: [0.22, 0.78, 0.25, 1] });
    void animation.finished.finally(() => {
      if (scope.current === node) node.style.removeProperty("will-change");
    });
    return () => {
      animation.stop();
      node.style.removeProperty("opacity");
      node.style.removeProperty("will-change");
    };
  }, [desktop, sceneKey, reduced, animate, scope]);
  return <div ref={scope} className="relative flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>;
}

type Props = Omit<HTMLMotionProps<"section">, "children"> & { children: ReactNode; open: boolean; desktop: boolean; expiring?: boolean; sceneKey?: string | null };

export const ChatScene = memo(function ChatScene({ open, desktop, sceneKey, expiring = false, children, className = "", ...props }: Props) {
  const reduced = useReducedMotion();
  const [retained, setRetained] = useState(open);
  if (open && !retained) setRetained(true);
  if ((desktop || reduced) && !open && retained) setRetained(false);
  const [lastOpenHeight, setLastOpenHeight] = useState(props.style?.height);
  if (open && lastOpenHeight !== props.style?.height) setLastOpenHeight(props.style?.height);
  const exiting = !desktop && !reduced && !open && retained;
  const visible = desktop || open || exiting;
  // Animate the transform as a whole so Motion can run the slide via WAAPI.
  return <motion.section {...props} data-chat-scene data-chat-open={open || undefined}
    layout={false}
    initial={false}
    animate={expiring ? { opacity: 0, transform: "scale(0.95)" }
      : { opacity: visible ? 1 : 0, transform: desktop || open || reduced ? "none" : "translateX(100%)" }}
    transition={reduced ? { duration: 0 } : open || desktop ? NAVIGATION_TRANSITION : NAVIGATION_EXIT_TRANSITION}
    onAnimationComplete={() => { if (!open) setRetained(false); }}
    onAnimationStart={reduced ? undefined : deferNavigationMedia}
    inert={!desktop && !open}
    aria-hidden={!desktop && !open}
    className={`${visible ? "flex" : "hidden"} ${desktop ? "relative" : "absolute inset-0 z-20"} min-h-0 min-w-0 flex-col overflow-hidden bg-transparent ${className}`}
    style={{ ...props.style,
      ...(exiting && !desktop && lastOpenHeight !== undefined ? { height: lastOpenHeight, maxHeight: lastOpenHeight } : {}),
      ...(!desktop && !reduced ? { willChange: "transform" } : {}),
      transformOrigin: "0% 50%" }}>
    <RetainedContent frozen={exiting}>
      <div data-chat-scene-content className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <ConversationContent desktop={desktop} sceneKey={sceneKey} reduced={reduced}>{children}</ConversationContent>
      </div>
    </RetainedContent>
  </motion.section>;
});
