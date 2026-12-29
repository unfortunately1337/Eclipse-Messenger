'use client';
import { useTranslation } from "@/components/LocaleProvider";


import React, { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AtSign } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import type { AppToastPayload } from "@/lib/client/app-toast";
import { appToast as toast } from "@/lib/client/app-toast";
import { MediaAvatar } from "@/components/ui/media";
import { profileQrUrl } from "@/lib/client/profile-qr";
import { VerifiedTitle } from "./VerifiedTitle";

const AnimatedAtSign = dynamic(() => import("@/components/ui/animated-at-sign"), {
  ssr: false,
  loading: () => <AtSign size={52} aria-hidden />,
});

interface CollectibleUsernameModalProps {
  isOpen: boolean;
  username: string | null;
  onClose: () => void;
  showToast?: (opts: AppToastPayload) => void;
  isSelf?: boolean;
  ownerName?: string | null;
  ownerAvatarUrl?: string | null;
  ownerLink?: string | null;
}

export function CollectibleUsernameModal({
  isOpen,
  username,
  onClose,
  showToast,
  isSelf = false,
  ownerName,
  ownerAvatarUrl,
  ownerLink,
}: CollectibleUsernameModalProps) {
  const t = useTranslation();
  const [copying, setCopying] = useState(false);
  const copyToastPending = useRef(false);
  const [isMobile, setIsMobile] = useState(false);
  const [displayedUsername, setDisplayedUsername] = useState<string | null>(username);

  React.useEffect(() => {
    setCopying(false);
    if (username) {
      setDisplayedUsername(username);
    }
  }, [username, isOpen]);

  React.useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 640);
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  const activeUsername = username || displayedUsername;
  const cleanUsername = (activeUsername ?? "").trim().replace(/^@+/, "");
  const formattedHandle = `@${cleanUsername}`;
  const targetName = isSelf ? t("вам") : (ownerName?.trim() || t("этому пользователю"));

  const notifyCopied = () => {
    if (!copyToastPending.current) return;
    copyToastPending.current = false;
    if (showToast) showToast({ title: t("Уникальное имя скопировано"), type: "success", icon: "copy" });
    else toast.success(t("Уникальное имя скопировано"));
  };
  const handleCopy = async () => {
    if (copying) return;
    setCopying(true);
    try {
      await navigator.clipboard.writeText(profileQrUrl(cleanUsername));
      copyToastPending.current = true;
      onClose();
    } catch {
      setCopying(false);
      if (showToast) showToast({ title: t("Не удалось скопировать ссылку"), type: "error" });
      else toast.error(t("Не удалось скопировать ссылку"));
    }
  };

  return (
    <AnimatePresence onExitComplete={notifyCopied}>
      {isOpen && cleanUsername && (
        <motion.div
          className="fixed inset-0 z-[450] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md select-none p-0 sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: .16 }}
          onClick={onClose}
        >
          <motion.div
            data-liquid-glass className="app-panel-surface relative w-full sm:max-w-[360px] rounded-t-[32px] sm:rounded-[32px] bg-[#1a1a1e]/95 border-0 p-6 pt-6 pb-7 shadow-[0_24px_70px_rgba(0,0,0,0.85)] backdrop-blur-2xl text-white flex flex-col items-center text-center touch-none"
            initial={isMobile ? { y: "100%", opacity: 0 } : { y: 24, scale: 0.94, opacity: 0 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={isMobile ? { y: "100%", opacity: 0 } : { y: 24, scale: 0.94, opacity: 0 }}
            transition={{
              type: "spring",
              damping: 28,
              stiffness: 320,
              mass: 0.8,
            }}
            drag={isMobile ? "y" : false}
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 70 || info.velocity.y > 350) {
                onClose();
              }
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Load the animated icon only while this panel is visible. */}
            <motion.div
              initial={{ opacity: 0, scale: 0.5, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.7, transition: { duration: 0.12 } }}
              transition={{
                type: "spring",
                stiffness: 280,
                damping: 20,
                mass: 0.75,
                delay: 0.08,
              }}
              className="profile-info-accent mb-4 flex size-[72px] shrink-0 items-center justify-center rounded-full bg-[color:var(--ui-accent-bg-strong,#8052d930)] select-none"
            >
              <div className="flex size-[52px] items-center justify-center [&_svg]:block">
                <AnimatedAtSign size={52} />
              </div>
            </motion.div>

            <h3 className="m-0 w-full min-w-0 break-words text-[14px] font-normal leading-5 text-zinc-400">
              <span className="profile-info-accent font-semibold">{formattedHandle}</span>{" — "}{t("коллекционное имя пользователя, принадлежащее")}
            </h3>
            <div className="mx-auto mt-3 flex h-10 min-w-0 max-w-full shrink-0 items-center gap-2 rounded-full bg-white/[0.08] py-1 pl-1 pr-3 text-left text-[14px] font-medium leading-5 text-white">
              <MediaAvatar src={ownerAvatarUrl ?? undefined} alt="" fallbackText={(ownerName?.trim() || targetName).slice(0, 2)} className="size-8 shrink-0 rounded-full" />
              <span className="min-w-0 truncate">{ownerLink ? <VerifiedTitle kind="user" link={ownerLink} emojiStatusInteractive={false}>{ownerName?.trim() || targetName}</VerifiedTitle> : ownerName?.trim() || targetName}</span>
            </div>
            <button type="button" onClick={() => void handleCopy()} disabled={copying}
              className="eclipse-accent-button mt-5 flex h-11 w-full items-center justify-center rounded-full border-0 px-4 text-[14px] font-semibold disabled:opacity-50">
              {t("Копировать ссылку")}
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
