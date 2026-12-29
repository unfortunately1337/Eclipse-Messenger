"use client";
import { useTranslation } from "@/components/LocaleProvider";


import { type CSSProperties, ReactNode, useId, useRef, useEffect, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { PANEL_EASE, PANEL_EXIT_TRANSITION, PANEL_TRANSITION, panelOverlayMotion, prioritizePanelTransition } from "@/lib/client/panel-motion";

type ConfirmationExtraAction = {
  label: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
};

type ConfirmationSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  details?: ReactNode;
  avatar?: ReactNode;
  actionLabel: ReactNode;
  actionIcon: LucideIcon | React.ComponentType<{ size?: number; className?: string }>;
  onAction: () => void;
  extraActions?: ConfirmationExtraAction[];
  cancelLabel?: ReactNode;
  actionDisabled?: boolean;
  actionClassName?: string;
  cancelClassName?: string;
  footerClassName?: string;
  iconClassName?: string;
  backdropClassName?: string;
  zIndex?: number;
  mobileSheet?: boolean;
  dialogStyle?: CSSProperties;
  hideCancel?: boolean;
  hideTitle?: boolean;
};

const desktopSnapshot = () => false;
const noSubscription = () => () => {};
const mobileSnapshot = () => window.matchMedia("(max-width: 767px)").matches;
function subscribeMobile(change: () => void) {
  const query = window.matchMedia("(max-width: 767px)");
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}

export function ConfirmationSheet({
  open,
  onOpenChange,
  title,
  description,
  details,
  avatar,
  actionLabel,
  actionIcon: ActionIcon,
  onAction,
  extraActions,
  cancelLabel,
  actionDisabled,
  actionClassName,
  cancelClassName,
  footerClassName,
  iconClassName,
  backdropClassName,
  zIndex = 120,
  mobileSheet = false,
  dialogStyle,
  hideCancel = false,
  hideTitle = false,
}: ConfirmationSheetProps) {
  const t = useTranslation();
  const reducedMotion = useReducedMotion();
  const fromBottom = useSyncExternalStore(mobileSheet ? subscribeMobile : noSubscription, mobileSheet ? mobileSnapshot : desktopSnapshot, desktopSnapshot);
  const dialogMotion = fromBottom ? panelOverlayMotion(reducedMotion, "bottom") : {
    initial: { opacity: 0, transform: reducedMotion ? "none" : "scale(.96)" },
    animate: { opacity: 1, transform: reducedMotion ? "none" : "scale(1)", transition: reducedMotion ? { duration: 0 } : PANEL_TRANSITION },
    exit: { opacity: 0, transform: reducedMotion ? "none" : "scale(.97)", transition: reducedMotion ? { duration: 0 } : PANEL_EXIT_TRANSITION },
    onAnimationStart: reducedMotion ? undefined : () => prioritizePanelTransition(PANEL_TRANSITION.duration * 1000),
  };
  const showTopVisual = Boolean(avatar || iconClassName || (!hideTitle && !details));
  const useCustomFooter = Boolean(footerClassName);
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus({ preventScroll: true });
    return () => { if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true }); };
  }, [open]);

  return (
    <AnimatePresence propagate>
      {open ? (
        <motion.div
          className={mobileSheet ? "fixed inset-0 flex items-end justify-center md:items-center md:p-4" : "fixed inset-0 flex items-center justify-center p-4"}
          style={{ zIndex }}
        >
          <motion.button
            type="button"
            data-dialog-scrim
            className={cn("absolute inset-0 bg-black/45", backdropClassName)}
            onClick={() => onOpenChange(false)}
            aria-label={t("Закрыть")}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : .13, ease: PANEL_EASE }}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descriptionId : undefined}
            ref={dialogRef}
            tabIndex={-1}
            data-confirmation-dialog
            data-mobile-sheet={fromBottom || undefined}
            style={dialogStyle}
            className={cn(
              "app-panel-surface relative w-full bg-[#242426] p-5 pt-6 text-left text-white outline-none",
              mobileSheet
                ? "max-w-none rounded-t-[32px] pb-[calc(20px+env(safe-area-inset-bottom))] md:max-w-[336px] md:rounded-[32px] md:pb-5"
                : "max-w-[336px] rounded-[32px]",
            )}
            {...dialogMotion}
            onKeyDown={(event) => {
              if (event.key === "Escape") { event.stopPropagation(); onOpenChange(false); }
              if (event.key !== "Tab") return;
              const controls = dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex="0"]');
              if (!controls?.length) { event.preventDefault(); return; }
              const first = controls[0], last = controls[controls.length - 1];
              if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) { event.preventDefault(); last.focus(); }
              else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialogRef.current)) { event.preventDefault(); first.focus(); }
            }}
            onClick={(event) => event.stopPropagation()}
          >
            {showTopVisual ? (
              avatar ? (
                <div className="mb-4 flex justify-center">
                  <div className="h-[72px] w-[72px] overflow-hidden rounded-full shadow-[0_6px_18px_rgba(0,0,0,0.28)]">
                    {avatar}
                  </div>
                </div>
              ) : (
                <div className="mb-4 flex justify-center">
                  <span
                    data-confirm-media
                    className={cn(
                      "inline-flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-full",
                      iconClassName,
                    )}
                  >
                    <ActionIcon size={30} />
                  </span>
                </div>
              )
            ) : null}

            <h3 id={titleId} className={hideTitle ? "sr-only" : "px-1 text-[18px] font-semibold leading-6 tracking-[-0.015em] text-white"}>{title}</h3>
            {description ? <div id={descriptionId} className="mt-2 px-1 text-[15px] font-normal leading-[1.4] text-white/85">{description}</div> : null}

            {details ? <div className={hideTitle ? undefined : "mt-4"}>{details}</div> : null}

            {useCustomFooter ? (
              <div className={cn("mt-5 flex flex-wrap items-center justify-end gap-2", footerClassName)}>
                {!hideCancel && <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className={cn("min-h-10 rounded-xl px-3 text-[14px] font-semibold tracking-[0.01em] text-[var(--ui-accent-solid,#c4b5fd)] transition-colors hover:bg-white/[0.05] focus-visible:outline-2 focus-visible:outline-offset-2", cancelClassName)}
                >
                  {cancelLabel ?? t("Отмена")}
                </button>}
                <button
                  type="button"
                  onClick={onAction}
                  disabled={actionDisabled}
                  className={cn(
                    "min-h-10 rounded-xl px-3 text-[14px] font-semibold tracking-[0.01em] text-red-400 transition-colors hover:bg-white/[0.05] hover:text-red-300 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-55",
                    actionClassName,
                  )}
                >
                  {actionLabel}
                </button>
              </div>
            ) : (
              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  data-confirm-pill={actionClassName ? "custom" : "danger"}
                  onClick={onAction}
                  disabled={actionDisabled}
                  className={cn(
                    "min-h-[48px] w-full cursor-pointer rounded-full px-5 text-[15.5px] font-semibold transition-[background-color,transform,opacity] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-55",
                    actionClassName,
                  )}
                >
                  {actionLabel}
                </button>
                {extraActions?.map((extra, index) => (
                  <button
                    key={index}
                    type="button"
                    data-confirm-pill={extra.className ? "custom" : "danger"}
                    onClick={extra.onClick}
                    disabled={extra.disabled}
                    className={cn(
                      "min-h-[48px] w-full cursor-pointer rounded-full px-5 text-[15.5px] font-semibold transition-[background-color,transform,opacity] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-55",
                      extra.className,
                    )}
                  >
                    {extra.label}
                  </button>
                ))}
                {!hideCancel && (
                  <button
                    type="button"
                    data-confirm-pill="cancel"
                    onClick={() => onOpenChange(false)}
                    className={cn(
                      "min-h-[48px] w-full cursor-pointer rounded-full px-5 text-[15.5px] font-semibold transition-[background-color,transform,opacity] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2",
                      cancelClassName,
                    )}
                  >
                    {cancelLabel ?? t("Отмена")}
                  </button>
                )}
              </div>
            )}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
