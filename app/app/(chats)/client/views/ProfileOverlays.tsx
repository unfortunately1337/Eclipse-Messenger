"use client";

import { MobileUserProfile, MobileChannelProfile, MobileGroupProfile } from "./profile-surface-loaders";
import { DeferredProfileSurface, ProfileChunkPending } from "./DeferredProfileSurface";

import { LogOut } from "lucide-react";

import { MdDelete } from "react-icons/md";
import { AnimatePresence } from "framer-motion";

import { ConfirmationSheet } from "@/components/ui/confirmation-sheet";
import { MediaAvatar } from "@/components/ui/media";
import { EclipseBotAvatar } from "../../EclipseChatUi";
import { DeleteConfirmHost } from "../delete-confirm-store";

import type { ChatPageStateModel } from "../controllers/useChatPageState";
import type { ChatInteractionModel } from "../controllers/useChatInteraction";
import type { ChatAppearanceModel } from "../controllers/useChatAppearance";
import type { ChatPageCallbacks } from "../controllers/chat-page-callbacks";
import { bindMobileUserProfile, type MobileUserProfileSources } from "../bindings/MobileUserProfile";
import { bindMobileChannelProfile, type MobileChannelProfileSources } from "../bindings/MobileChannelProfile";
import { bindMobileGroupProfile, type MobileGroupProfileSources } from "../bindings/MobileGroupProfile";

import { bindOwnMobileProfile } from "../bindings/OwnProfileSurface";

export interface ProfileOverlaysOwnSources {
  readonly page: Pick<ChatPageStateModel, "t" | "ownProfileSurface"> & {
    notificationAndContacts: Pick<ChatPageStateModel["notificationAndContacts"], "directChatDeleteConfirm" | "setDirectChatDeleteConfirm">;
    mediaAndChannel: Pick<ChatPageStateModel["mediaAndChannel"], "channelDangerAction" | "channelModalData" | "setChannelDangerAction" | "channelLeaving" | "channelDeleting">;

  };
  readonly interaction: Pick<ChatInteractionModel, "deleteDirectChat">;
  readonly appearance: Pick<ChatAppearanceModel, "themedModalBackdropClassName">;
  readonly callbacks: Pick<ChatPageCallbacks, "confirmChannelDangerAction">;
}

export type ProfileOverlaysSources = ProfileOverlaysOwnSources & MobileUserProfileSources & MobileChannelProfileSources & MobileGroupProfileSources;

export function ProfileOverlays({ sources }: { sources: ProfileOverlaysSources }) {
  const { t, ownProfileSurface } = sources.page;
  const { directChatDeleteConfirm, setDirectChatDeleteConfirm } = sources.page.notificationAndContacts;
  const { channelDangerAction, channelModalData, setChannelDangerAction, channelLeaving, channelDeleting } = sources.page.mediaAndChannel;
  const { deleteDirectChat } = sources.interaction;
  const { themedModalBackdropClassName } = sources.appearance;
  const { confirmChannelDangerAction } = sources.callbacks;
  const target = sources.page.detailsTargetRef?.current;
  const ownLink = sources.page.account.selfProfile?.link;
  const ownProfile = Boolean(ownLink && target?.kind === "direct" && target.link.toLowerCase() === ownLink.toLowerCase());
  const ownMobileOpen = !sources.page.panels.isDesktop && ownProfileSurface.open && !(ownProfile && sources.page.profileModalOpen);
  return (
    <>
      <div className="contents" inert={ownMobileOpen || undefined} aria-hidden={ownMobileOpen || undefined} style={ownMobileOpen ? { visibility: "hidden" } : undefined}>
        <DeferredProfileSurface open={!sources.page.panels.isDesktop && sources.page.profileModalOpen} pending={() => <ProfileChunkPending own={ownProfile} label={t("Загрузка...")} closeLabel={t(ownProfile ? "Назад" : "Закрыть")} onClose={() => sources.page.setProfileModalOpen(false)} />}>
          {() => <MobileUserProfile {...bindMobileUserProfile(sources)} />}
        </DeferredProfileSurface>
        <DeferredProfileSurface open={!sources.page.panels.isDesktop && sources.page.mediaAndChannel.channelModalOpen} pending={() => <ProfileChunkPending label={t("Загрузка...")} closeLabel={t("Закрыть")} onClose={() => sources.page.mediaAndChannel.setChannelModalOpen(false)} />}>
          {() => <MobileChannelProfile {...bindMobileChannelProfile(sources)} />}
        </DeferredProfileSurface>
        <DeferredProfileSurface open={!sources.page.panels.isDesktop && sources.page.groupDetails.groupModalOpen} pending={() => <ProfileChunkPending label={t("Загрузка...")} closeLabel={t("Закрыть")} onClose={() => sources.page.groupDetails.setGroupModalOpen(false)} />}>
          {() => <MobileGroupProfile {...bindMobileGroupProfile(sources)} />}
        </DeferredProfileSurface>
      </div>
      <AnimatePresence>
        {directChatDeleteConfirm ? (
          directChatDeleteConfirm.chatType === "eclipse" ? (
            <ConfirmationSheet
              open
              onOpenChange={(open) => {
                if (!open) setDirectChatDeleteConfirm(null);
              }}
              avatar={<EclipseBotAvatar className="h-[72px] w-[72px]" />}
              title={t("Удалить чат?")}
              description={t("Чат с {0} будет удалён только у вас.", { 0: directChatDeleteConfirm.displayName })}
              actionLabel={t("Удалить у себя")}
              actionIcon={MdDelete}
              onAction={() => {
                const target = directChatDeleteConfirm;
                setDirectChatDeleteConfirm(null);
                void deleteDirectChat(target.link, "mine");
              }}
              backdropClassName={themedModalBackdropClassName}
              zIndex={92}
            />
          ) : (
            <ConfirmationSheet
              open
              onOpenChange={(open) => {
                if (!open) setDirectChatDeleteConfirm(null);
              }}
              avatar={
                <MediaAvatar
                  src={directChatDeleteConfirm.avatarUrl ?? undefined}
                  alt={directChatDeleteConfirm.displayName}
                  fallbackText={directChatDeleteConfirm.displayName.slice(0, 1)}
                  className="h-[72px] w-[72px]"
                  autoPlay
                />
              }
              title={t("Удалить чат?")}
              description={t("Выберите, как удалить чат с {0}.", { 0: directChatDeleteConfirm.displayName })}
              actionLabel={t("Удалить у себя")}
              actionIcon={MdDelete}
              onAction={() => {
                const target = directChatDeleteConfirm;
                setDirectChatDeleteConfirm(null);
                void deleteDirectChat(target.link, "mine");
              }}
              extraActions={[
                {
                  label: t("Удалить у всех"),
                  onClick: () => {
                    const target = directChatDeleteConfirm;
                    setDirectChatDeleteConfirm(null);
                    void deleteDirectChat(target.link, "everyone");
                  },
                },
              ]}
              backdropClassName={themedModalBackdropClassName}
              zIndex={92}
            />
          )
        ) : null}
      </AnimatePresence>
      <DeleteConfirmHost backdropClassName={themedModalBackdropClassName} />
      <AnimatePresence>
        {channelDangerAction && channelModalData?.channel ? (
          <ConfirmationSheet
            open
            onOpenChange={(open) => {
              if (!open) setChannelDangerAction(null);
            }}
            title={channelDangerAction === "delete" ? t("Удалить канал?") : t("Покинуть канал?")}
            avatar={
              <MediaAvatar
                src={channelModalData.channel.avatarUrl ?? undefined}
                alt={channelModalData.channel.name}
                fallbackText={channelModalData.channel.name.slice(0, 1)}
                className="h-[72px] w-[72px]"
                autoPlay
              />
            }
            description={
              channelDangerAction === "delete"
                ? t("Это действие удалит канал и все посты.")
                : t("Вы выйдете из канала и перестанете получать новые посты.")
            }
            actionLabel={channelDangerAction === "delete" ? t("Удалить") : t("Покинуть")}
            actionIcon={channelDangerAction === "delete" ? MdDelete : LogOut}
            actionDisabled={channelLeaving || channelDeleting}
            onAction={() => void confirmChannelDangerAction()}
            backdropClassName={themedModalBackdropClassName}
            zIndex={92}
          />
        ) : null}
      </AnimatePresence>
      <div className="contents" inert={!ownMobileOpen || undefined}>
        <DeferredProfileSurface key={ownProfileSurface.scopeKey} open={ownMobileOpen} pending={() => <ProfileChunkPending own label={t("Загрузка...")} closeLabel={t("Назад")} onClose={ownProfileSurface.closeSurface} />}>
          {() => <MobileUserProfile {...bindOwnMobileProfile(bindMobileUserProfile(sources), ownProfileSurface)} />}
        </DeferredProfileSurface>
      </div>
    </>
  );
}
