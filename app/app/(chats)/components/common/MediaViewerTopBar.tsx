"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, Download } from "lucide-react";
import { IoEllipsisHorizontal } from "react-icons/io5";
import { MdDelete } from "react-icons/md";
import { useTranslation } from "@/components/LocaleProvider";
import { Spinner } from "@/components/ui/spinner";
import { LIQUID_GLASS_STYLE } from "@/components/ui/skiper91";
import { anchoredMenuMotion } from "@/lib/client/panel-motion";
import { PROFILE_ACTION_MENU_GAP, profileActionMenuOrigin } from "@/lib/client/profile-action-style";
import { getProfileMenuVisualStyle } from "@/lib/client/panel-visual";
import { cn } from "@/lib/utils";

export function MediaViewerTopBar({
  authorName,
  dateText,
  galleryText,
  src,
  downloadLabel,
  onDownload,
  isMine,
  menuOpen: controlledMenuOpen,
  onToggleMenu,
  onAuthorClick,
  onClose,
  onDelete,
  deleting,
  visible = true,
}: {
  authorName: string;
  authorAvatarUrl?: string | null;
  dateText: string;
  galleryText?: string | null;
  src: string;
  downloadLabel: string;
  onDownload?: () => void;
  isMine?: boolean;
  menuOpen?: boolean;
  onToggleMenu?: () => void;
  onAuthorClick?: () => void;
  onClose: () => void;
  onDelete?: () => void;
  deleting?: boolean;
  visible?: boolean;
}) {
  const t = useTranslation();
  const reduced = useReducedMotion();
  const [internalMenuOpen, setInternalMenuOpen] = useState(false);
  const [moreOrigin, setMoreOrigin] = useState("calc(100% - 22px) -30px");
  const menuOpen = controlledMenuOpen ?? internalMenuOpen;
  const setMenuOpen = (next: boolean) => {
    if (controlledMenuOpen !== undefined) {
      if (next !== controlledMenuOpen) onToggleMenu?.();
    } else {
      setInternalMenuOpen(next);
    }
  };

  const menuRootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const transparentVisual =
    typeof document !== "undefined"
      ? document.documentElement.dataset.appTransparentVisual !== "false"
      : true;

  useEffect(() => {
    if (!visible && menuOpen) setMenuOpen(false);
  }, [visible]);

  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRootRef.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setMenuOpen(false);
        menuRootRef.current?.querySelector<HTMLButtonElement>("[aria-expanded]")?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape, true);
    };
  }, [menuOpen]);

  const displayName = isMine || authorName === "Вы" ? t("Вы") : authorName;
  const canClickAuthor = !isMine && displayName !== t("Вы") && displayName !== "Вы" && Boolean(onAuthorClick);
  const menuItemClass =
    "flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 text-left text-[14px] font-medium text-zinc-100 transition-colors hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-white/50 disabled:opacity-40 cursor-pointer";

  return (
    <div
      inert={!visible}
      className={cn(
        "pointer-events-none fixed inset-x-0 top-0 z-50 transition-[opacity,transform] duration-200 ease-out",
        visible ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-2"
      )}
    >
      <div className="w-full grid grid-cols-[1fr_auto_1fr] items-center pt-[max(env(safe-area-inset-top),12px)] md:pt-4 pb-3 px-3 sm:px-5 md:px-7 pointer-events-none">
        {/* Left: Back Arrow */}
        <div className={cn("flex items-center justify-start md:justify-end md:pr-28 lg:pr-36", "pointer-events-none")}>
          <button
            type="button"
            data-media-viewer-controls
            onClick={onClose}
            data-liquid-glass style={LIQUID_GLASS_STYLE}
            className={cn(
              "flex size-10 md:size-11 shrink-0 items-center justify-center rounded-full border text-white/90 hover:text-white hover:border-white/20 hover:scale-105 active:scale-95 transition-all cursor-pointer shadow-xl select-none",
              visible ? "pointer-events-auto" : "pointer-events-none"
            )}
            aria-label={t("Назад")}
            title={t("Назад")}
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>
        </div>

        {/* Center: Nickname & Date */}
        <div className={cn("flex flex-col items-center justify-center select-none text-center shrink-0 px-2 md:px-0", "pointer-events-none")}>
          <div
            data-media-viewer-controls
            {...(canClickAuthor ? { onClick: onAuthorClick, role: "button", tabIndex: 0 } : {})}
            data-liquid-glass style={LIQUID_GLASS_STYLE}
            className={cn(
              "flex flex-col items-center justify-center rounded-full px-4 sm:px-5 md:px-6 py-1.5 border shadow-xl text-center transition-all",
              visible ? "pointer-events-auto" : "pointer-events-none",
              canClickAuthor
                ? "cursor-pointer hover:bg-white/10 active:scale-[0.98]"
                : "cursor-default"
            )}
          >
            <span className="truncate text-[13.5px] md:text-[14px] font-semibold text-white/95 leading-tight max-w-[130px] sm:max-w-[200px] md:max-w-[340px] text-center block">
              {displayName}
            </span>
            <span className="truncate text-[10.5px] md:text-[11px] text-white/60 leading-tight mt-0.5 max-w-[130px] sm:max-w-[200px] md:max-w-[340px] text-center block">
              {dateText}
            </span>
          </div>
          {galleryText ? (
            <div
              data-media-viewer-controls
              data-liquid-glass style={LIQUID_GLASS_STYLE}
              className={cn(
                "mt-1 flex items-center justify-center rounded-full px-3 py-0.5 border shadow-md text-center",
                visible ? "pointer-events-auto" : "pointer-events-none"
              )}
            >
              <span className="text-[10.5px] md:text-[11px] font-medium text-white/75 leading-tight text-center block">
                {galleryText}
              </span>
            </div>
          ) : null}
        </div>

        {/* Right: Single "..." button opening profile-style Liquid Glass menu */}
        <div className="flex items-center justify-end md:justify-start md:pl-28 lg:pl-36 pointer-events-none">
          <div
            ref={menuRootRef}
            data-media-viewer-controls
            className={cn("relative shrink-0", visible ? "pointer-events-auto" : "pointer-events-none")}
          >
            <button
              type="button"
              onClick={event => {
                if (!menuOpen && menuRootRef.current) {
                  setMoreOrigin(profileActionMenuOrigin(event.currentTarget, menuRootRef.current));
                }
                setMenuOpen(!menuOpen);
              }}
              aria-expanded={menuOpen}
              aria-controls={menuId}
              aria-label={t("Ещё")}
              title={t("Ещё")}
              data-liquid-glass
              style={LIQUID_GLASS_STYLE}
              className="flex size-10 md:size-11 shrink-0 items-center justify-center rounded-full border text-white/90 hover:text-white hover:border-white/20 active:scale-[0.96] transition-[color,border-color,transform] duration-200 cursor-pointer shadow-xl select-none"
            >
              <IoEllipsisHorizontal size={21} aria-hidden />
            </button>
            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  id={menuId}
                  data-profile-action-menu
                  role="menu"
                  aria-label={t("Ещё")}
                  className="absolute right-0 z-50 w-[232px] max-w-[calc(100vw-24px)] rounded-[22px] p-1.5 text-zinc-100"
                  style={{ ...getProfileMenuVisualStyle(transparentVisual), top: `calc(100% + ${PROFILE_ACTION_MENU_GAP}px)`, transformOrigin: moreOrigin }}
                  {...anchoredMenuMotion(reduced, "right")}
                >
                  {onDownload ? (
                    <button
                      type="button"
                      role="menuitem"
                      className={menuItemClass}
                      onClick={() => {
                        setMenuOpen(false);
                        onDownload();
                      }}
                    >
                      <Download size={19} className="shrink-0 text-zinc-400" aria-hidden />
                      <span>{t("Скачать")}</span>
                    </button>
                  ) : (
                    <a
                      href={src}
                      download
                      role="menuitem"
                      aria-label={downloadLabel}
                      className={menuItemClass}
                      onClick={() => setMenuOpen(false)}
                    >
                      <Download size={19} className="shrink-0 text-zinc-400" aria-hidden />
                      <span>{t("Скачать")}</span>
                    </a>
                  )}
                  {onDelete ? (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={deleting}
                      className={cn(menuItemClass, "text-red-400 hover:bg-red-500/12 hover:text-red-300")}
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete();
                      }}
                    >
                      {deleting ? (
                        <Spinner className="size-4 shrink-0 text-red-400 animate-spin" />
                      ) : (
                        <MdDelete size={20} className="shrink-0" aria-hidden />
                      )}
                      <span>{deleting ? t("Удаление") : t("Удалить")}</span>
                    </button>
                  ) : null}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
