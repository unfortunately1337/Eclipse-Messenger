"use client";

import { type TranslationValues, translate as t } from "@/lib/i18n/translate";
import { type ProfileBatchItem } from "../types";
import { VerifiedTitle } from "../components/common/VerifiedTitle";
import { panelOverlayMotion } from "@/lib/client/panel-motion";
import { memo } from "react";
import { ArrowLeft, Search } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { MediaAvatar } from "@/components/ui/media";
import { OnlineStatusDot } from "@/components/ui/online-status-dot";
import { Spinner } from "@/components/ui/spinner";
import { getPresenceStatusText } from "@/lib/client/presence-status";
import { SecretChatSetupWizard } from "../components/common/SecretChatSetupWizard";

export interface CreateSecretChatPanelProps {
  secretChatCreateOpen: boolean;
  secretChatCreateStep: "details" | "members";
  setSecretChatCreateOpen: React.Dispatch<React.SetStateAction<boolean>>;
  t: (source: string, values?: TranslationValues | undefined) => string;
  secretChatSearchQuery: string;
  setSecretChatSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  createChatContactsLoading: boolean;
  contactsForAdd: { id: string; link: string; alias: string; avatarUrl?: string | null | undefined; displayName?: string | undefined; }[];
  readProfileFromCache: (userId: string) => ProfileBatchItem | null;
  onlineUserIds: Set<string>;
  lastOfflineAtByUserId: Record<string, number>;
  presenceNowTs: number;
  selfId: string | null;
  setSecretChatSelectedUserIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setSecretChatTitle: React.Dispatch<React.SetStateAction<string>>;
  setSecretChatCreateStep: React.Dispatch<React.SetStateAction<"details" | "members">>;
  handleSecretChatPresetSelect: (preset: "custom" | "1h" | "1d" | "1w" | "1m") => void;
  secretChatLifetimePreset: "custom" | "1h" | "1d" | "1w" | "1m";
  secretChatLifetimeDays: number;
  setSecretChatLifetimeDays: React.Dispatch<React.SetStateAction<number>>;
  secretChatLifetimeHours: number;
  setSecretChatLifetimeHours: React.Dispatch<React.SetStateAction<number>>;
  secretChatLifetimeMinutes: number;
  setSecretChatLifetimeMinutes: React.Dispatch<React.SetStateAction<number>>;
  submitCreateSecretChat: (options?: { codeword?: string }) => Promise<void>;
  secretChatCreating: boolean;
  secretChatSelectedUserIds: Set<string>;
}

export const CreateSecretChatPanel = memo(function CreateSecretChatPanel({ secretChatCreateOpen, secretChatCreateStep, setSecretChatCreateOpen, t, secretChatSearchQuery, setSecretChatSearchQuery, createChatContactsLoading, contactsForAdd, readProfileFromCache, onlineUserIds, lastOfflineAtByUserId, presenceNowTs, selfId, setSecretChatSelectedUserIds, setSecretChatTitle, setSecretChatCreateStep, handleSecretChatPresetSelect, secretChatLifetimePreset, secretChatLifetimeDays, setSecretChatLifetimeDays, secretChatLifetimeHours, setSecretChatLifetimeHours, secretChatLifetimeMinutes, setSecretChatLifetimeMinutes, submitCreateSecretChat, secretChatCreating, secretChatSelectedUserIds }: CreateSecretChatPanelProps) {
  const reducedMotion = useReducedMotion();
  return (
    <AnimatePresence>
      {secretChatCreateOpen ? (
        <motion.div
          className="fixed inset-0 z-[94] flex justify-start p-0"
        >
          {/* Backdrop — only for the details step so user can close */}
          {secretChatCreateStep === "details" && (
            <motion.button
              type="button"
              className="absolute inset-0 bg-black/38"
              onClick={() => setSecretChatCreateOpen(false)}
              aria-label={t("Закрыть")}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            />
          )}

          <motion.div
            className="app-panel-surface relative flex h-full w-full flex-col overflow-hidden bg-[#1f1f1f] text-zinc-100 shadow-[18px_0_42px_rgba(0,0,0,0.30)] md:w-[350px] lg:w-[370px]"
            {...panelOverlayMotion(reducedMotion, "left")}
          >
            {/* ---- STEP 1: Contact picker ---- */}
            {secretChatCreateStep === "members" && (
              <>
                {/* Header */}
                <div className="flex h-14 shrink-0 items-center gap-3 px-4">
                  <button
                    type="button"
                    onClick={() => setSecretChatCreateOpen(false)}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-zinc-300 transition-colors hover:bg-white/8 hover:text-white"
                    aria-label={t("Закрыть")}
                  >
                    <ArrowLeft size={24} />
                  </button>
                  <h2 className="flex-1 truncate text-[21px] font-semibold leading-none text-zinc-50">{t("Секретный чат")}</h2>
                </div>

                <div className="px-4 pb-3 pt-1">
                  <div className="relative flex h-[40px] w-full items-center rounded-xl bg-[#212124] px-3.5 transition-colors focus-within:bg-[#28282c]">
                    <Search size={18} strokeWidth={1.8} className="text-[#707076] shrink-0" />
                    <input
                      value={secretChatSearchQuery}
                      onChange={(e) => setSecretChatSearchQuery(e.target.value)}
                      placeholder={t("Поиск контактов...")}
                      className="ml-2.5 w-full bg-transparent text-[15px] font-normal text-zinc-100 placeholder:text-[#707076] outline-none focus:ring-0"
                      autoComplete="off"
                      autoFocus
                    />
                  </div>
                </div>

                {/* Contact list — same item layout as the real chat list */}
                <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto pt-1">
                  {createChatContactsLoading ? (
                    <div className="grid min-h-[180px] place-items-center">
                      <Spinner className="h-6 w-6 text-zinc-400" />
                    </div>
                  ) : contactsForAdd.length === 0 ? (
                    <div className="px-5 py-8 text-center text-[15px] text-zinc-400">{t("Нет знакомых.")}</div>
                  ) : (
                    <>
                      {contactsForAdd
                        .filter((c) => {
                          const q = secretChatSearchQuery.trim().toLowerCase();
                          if (!q) return true;
                          const name = c.alias || c.displayName || c.link || "";
                          return name.toLowerCase().includes(q) || c.link.toLowerCase().includes(q);
                        })
                        .map((contact) => {
                          const displayName = contact.alias || contact.displayName || contact.link;
                          const cachedProfile = readProfileFromCache(contact.id);
                          const isOnline = onlineUserIds.has(contact.id);
                          const statusText = t(getPresenceStatusText(
                            contact.id,
                            onlineUserIds,
                            lastOfflineAtByUserId,
                            presenceNowTs,
                            contact.id === selfId || cachedProfile?.presenceVisibility !== "none",
                            contact.id === selfId || cachedProfile?.lastSeenVisibility !== "none",
                          ));
                          return (
                            <button
                              key={contact.id}
                              type="button"
                              onClick={() => {
                                setSecretChatSelectedUserIds(new Set([contact.id]));
                                setSecretChatTitle(displayName);
                                setSecretChatCreateStep("details");
                              }}
                              className="mx-3 w-[calc(100%-24px)] rounded-[16px] px-3.5 py-2 text-left outline-none transition-all duration-200 hover:bg-white/[0.05] active:scale-[0.99] flex items-center justify-between gap-3.5"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="relative shrink-0">
                                  <MediaAvatar
                                    src={contact.avatarUrl ?? undefined}
                                    alt={displayName}
                                    className="h-10 w-10 rounded-full"
                                    fallbackText={displayName.slice(0, 1)}
                                    autoPlay
                                  />
                                  {isOnline && <OnlineStatusDot className="bottom-0.5 right-0.5 h-2.5 w-2.5" />}
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-[14.5px] font-semibold text-zinc-100"><VerifiedTitle kind="user" link={contact.link}>{displayName}</VerifiedTitle></p>
                                  <p className="mt-0.5 truncate text-[12px] font-medium text-zinc-400">{statusText}</p>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                    </>
                  )}
                </div>
              </>
            )}

            {/* ---- STEP 2: Duration picker ---- */}
            {secretChatCreateStep === "details" && <>
                <div className="flex h-14 shrink-0 items-center gap-3 px-4">
                  <button type="button" disabled={secretChatCreating} onClick={() => setSecretChatCreateStep("members")} aria-label={t("Назад")} className="grid size-10 shrink-0 place-items-center rounded-full text-zinc-400 hover:bg-white/5 disabled:opacity-40"><ArrowLeft size={22} /></button>
                  <h2 className="text-[20px] font-semibold text-zinc-100">{t("Секретный чат")}</h2>
                </div>
                <SecretChatSetupWizard key={[...secretChatSelectedUserIds].sort().join(":")}
                  days={secretChatLifetimeDays} hours={secretChatLifetimeHours} minutes={secretChatLifetimeMinutes}
                  onDaysChange={setSecretChatLifetimeDays} onHoursChange={setSecretChatLifetimeHours} onMinutesChange={setSecretChatLifetimeMinutes}
                  busy={secretChatCreating} canCreate={secretChatSelectedUserIds.size > 0}
                  onCreate={codeword => submitCreateSecretChat({ codeword })} />
              </>}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
});
