import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/utils";
import type { ActivityIndicatorKind } from "../../types";
import styles from "./ActivityStatus.module.css";

export function ActivityStatusIndicator({
  kind,
  className,
  isEcli = false,
}: {
  kind: ActivityIndicatorKind;
  className?: string;
  isEcli?: boolean;
}) {
  if (kind === "typing") {
    return (
      <span
        data-typing-indicator
        className={cn("inline-flex h-3 shrink-0 items-center gap-0.5 text-current", className)}
        aria-hidden="true"
      >
        {[0, 1, 2].map((index) => (
          <span
            key={index}
            className={cn(styles.typingDot, "block size-1 shrink-0 rounded-full bg-current")}
          />
        ))}
      </span>
    );
  }

  if (kind === "recording") {
    return (
      <svg
        data-recording-indicator
        className={cn("block size-3.5 shrink-0", className)}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2"
        aria-hidden="true"
      >
        <path d="M2 10v3" />
        <path className={styles.recordingBar} d="M6 6v11" />
        <path className={styles.recordingBar} d="M10 3v18" />
        <path className={styles.recordingBar} d="M14 8v7" />
        <path className={styles.recordingBar} d="M18 5v13" />
        <path d="M22 10v3" />
      </svg>
    );
  }

  return (
    <span
      data-sending-indicator
      className={cn(
        styles.sendingDot,
        "block size-1.5 shrink-0 rounded-full bg-current",
        isEcli && "bg-white",
        className,
      )}
      aria-hidden="true"
    />
  );
}

export function ActivityStatusLabel({
  kind,
  text,
  className,
  isEcli = false,
}: {
  kind: ActivityIndicatorKind;
  text: string;
  className?: string;
  balanced?: boolean;
  isEcli?: boolean;
}) {
  return (
    <span className={cn("inline-flex min-w-0 max-w-full items-center gap-1.5 text-left text-[14px] font-medium leading-5 text-zinc-500 dark:text-zinc-400", className)}>
      <ActivityStatusIndicator kind={kind} className="shrink-0" isEcli={isEcli} />
      <span className="truncate">{text}</span>
    </span>
  );
}

export function SmoothStatusLine({
  text,
  kind,
  className,
  labelClassName,
  align = "left",
  isEcli = false,
}: {
  text: string;
  kind?: ActivityIndicatorKind | null;
  className?: string;
  labelClassName?: string;
  align?: "left" | "center";
  isEcli?: boolean;
}) {
  return (
    <div className={cn("flex min-w-0 max-w-full items-center overflow-hidden", className, align === "center" ? "justify-center text-center" : "justify-start text-left")}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={`${kind ?? "status"}:${text}`}
          initial={{ opacity: 0, y: kind ? 0 : 2 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: kind ? 0 : -2 }}
          transition={{ duration: 0.14, ease: "easeOut" }}
          className={cn(
            "inline-flex min-w-0 max-w-full items-center",
            align === "center" ? "justify-center text-center" : "justify-start text-left",
          )}
        >
          {kind ? (
            <ActivityStatusLabel
              kind={kind}
              text={text}
              className={cn("text-[11px] leading-none", labelClassName)}
              isEcli={isEcli}
            />
          ) : (
            <span className={cn("block max-w-full truncate text-[11px] leading-none", labelClassName)}>{text}</span>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
