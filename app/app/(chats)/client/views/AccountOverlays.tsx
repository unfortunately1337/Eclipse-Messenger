"use client";

import { SecretChatInfoDialog } from "../../components/common/SecretChatInfoDialog";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "framer-motion";
import { isRealMediaAvatar } from "@/components/ui/media";
import { useTranslation } from "@/components/LocaleProvider";
import { apiRequest } from "@/lib/client/http";
import { broadcastProfileUpdated } from "@/lib/client/local-updates";

const AvatarMediaViewerModal = dynamic(() => import("../../components/common/AvatarMediaViewerModal").then(module => module.AvatarMediaViewerModal), { ssr: false, loading: () => null });
const CollectibleUsernameModal = dynamic(() => import("../../components/common/CollectibleUsernameModal").then(module => module.CollectibleUsernameModal), { ssr: false, loading: () => null });

import { showAppToast } from "@/lib/client/app-toast";

import ProfileQrPanel from "@/components/ProfileQrPanel";

import { clearChatMemoryCaches } from "../chat-cache";

import { SettingsDrawer } from "../lazy-panels";

import { ProfileLinkEditor } from "../ProfileLinkEditor";

import type { ChatPageStateModel } from "../controllers/useChatPageState";
import type { ChatPagePresentationModel } from "../controllers/useChatPagePresentation";
import type { ChatAppearanceModel } from "../controllers/useChatAppearance";
import type { ActiveConversationModel } from "../controllers/useActiveConversation";
import type { ConversationPresentationModel } from "../controllers/useConversationPresentation";
import type { ChatStoriesModel } from "../controllers/useChatStories";

import { bindProfileLinkEditor, type ProfileLinkEditorSources } from "../bindings/ProfileLinkEditor";

export interface AccountOverlaysOwnSources {
  readonly page: Pick<ChatPageStateModel, "ownProfileSurface" | "editingOwnProfile" | "settingsPanelOpen" | "settingsDrawerLoaded" | "liveBackgroundLayerSettings" | "setChatListMenuOpen" | "requestedSettingsParam" | "finishProfileMoonsExit" | "moonsFromProfile" | "walletOwnerId" | "avatarViewerData" | "setAvatarViewerData" | "profileData" | "contactDraftDisplayName"> & {
    dataSaver: ChatPageStateModel["dataSaver"];
    profileNavigation: Pick<ChatPageStateModel["profileNavigation"], "qrModalProfile" | "setQrModalProfile">;
    account: Pick<ChatPageStateModel["account"], "selfProfile" | "setSelfProfile" | "selfId">;
    storyDraft: Pick<ChatPageStateModel["storyDraft"], "animateSelfStoryRing">;
    secretChatDraft: Pick<ChatPageStateModel["secretChatDraft"], "secretChatInfoOpen" | "setSecretChatInfoOpen">;
    panels: Pick<ChatPageStateModel["panels"], "isDesktop">;
    contactEditor: Pick<ChatPageStateModel["contactEditor"], "collectibleModalUsername" | "setCollectibleModalUsername" | "contactExists">;

  };
  readonly view: Pick<ChatPagePresentationModel, "handleSettingsTransitionComplete" | "closeSettingsPanel" | "handleSettingsThemeUpdate" | "uploadSettingsMedia" | "openSettingsStory">;
  readonly appearance: Pick<ChatAppearanceModel, "uiAccentStyle">;
  readonly active: Pick<ActiveConversationModel, "leftSidebarThemeStyle" | "chatProfileModalThemeStyle">;
  readonly presentation: Pick<ConversationPresentationModel, "mobileChatOpen">;
  readonly stories: Pick<ChatStoriesModel, "selfStoryGroup">;
}

export type AccountOverlaysSources = AccountOverlaysOwnSources & ProfileLinkEditorSources;

export function AccountOverlays({ sources }: { sources: AccountOverlaysSources }) {
  const { ownProfileSurface, settingsPanelOpen, settingsDrawerLoaded, liveBackgroundLayerSettings, setChatListMenuOpen, requestedSettingsParam, finishProfileMoonsExit, moonsFromProfile, walletOwnerId, avatarViewerData, setAvatarViewerData, profileData, contactDraftDisplayName } = sources.page;
  const { qrModalProfile, setQrModalProfile } = sources.page.profileNavigation;
  const { selfProfile, setSelfProfile, selfId } = sources.page.account;
  const { animateSelfStoryRing } = sources.page.storyDraft;
  const { secretChatInfoOpen, setSecretChatInfoOpen } = sources.page.secretChatDraft;
  const { isDesktop } = sources.page.panels;
  const { collectibleModalUsername, setCollectibleModalUsername, contactExists } = sources.page.contactEditor;
  const { handleSettingsTransitionComplete, closeSettingsPanel, handleSettingsThemeUpdate, uploadSettingsMedia, openSettingsStory } = sources.view;
  const { uiAccentStyle } = sources.appearance;
  const { leftSidebarThemeStyle, chatProfileModalThemeStyle } = sources.active;
  const { mobileChatOpen } = sources.presentation;
  const { selfStoryGroup } = sources.stories;
  const t = useTranslation();
  const [deletingAvatar, setDeletingAvatar] = useState(false);
  const avatarViewerOpen = Boolean(avatarViewerData?.open && isRealMediaAvatar(avatarViewerData?.mediaUrl));
  const collectibleOpen = Boolean(ownProfileSurface.collectibleUsername || collectibleModalUsername);
  const [avatarViewerMounted, setAvatarViewerMounted] = useState(avatarViewerOpen);
  const [collectibleMounted, setCollectibleMounted] = useState(collectibleOpen);
  useEffect(() => { if (avatarViewerOpen) setAvatarViewerMounted(true); }, [avatarViewerOpen]);
  useEffect(() => { if (collectibleOpen) setCollectibleMounted(true); }, [collectibleOpen]);
  const isOwnAvatarViewer = Boolean(avatarViewerData?.isSelf && selfId);
  const handleDeleteOwnAvatar = useCallback(async () => {
    if (!selfId || deletingAvatar) return;
    try {
      setDeletingAvatar(true);
      await apiRequest("/api/settings/profile", {
        method: "PATCH",
        body: JSON.stringify({ avatarUrl: null }),
      });
      setSelfProfile((prev) => (prev ? { ...prev, avatarUrl: null } : prev));
      if (selfProfile) {
        broadcastProfileUpdated({
          id: selfProfile.id,
          link: selfProfile.link,
          secondaryLinks: selfProfile.secondaryLinks,
          displayName: selfProfile.displayName,
          avatarUrl: null,
          description: selfProfile.description ?? null,
        });
      }
      setAvatarViewerData(null);
      showAppToast({ title: t("Фотография профиля удалена"), type: "success" });
    } catch {
      showAppToast({ title: t("Не удалось удалить фотографию"), type: "error" });
    } finally {
      setDeletingAvatar(false);
    }
  }, [deletingAvatar, selfId, selfProfile, setAvatarViewerData, setSelfProfile, t]);
  return (
    <>
      <AnimatePresence>
        {qrModalProfile ? (
          <motion.div
            className="fixed inset-0 z-[160] flex items-center justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <div
              className="absolute inset-0 bg-black/70 backdrop-blur-md cursor-pointer"
              onClick={() => setQrModalProfile(null)}
            />
            <motion.div
              className="relative z-10 flex h-[min(740px,calc(100dvh-24px))] w-[calc(100%-24px)] max-w-sm overflow-hidden rounded-[28px]"
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              <ProfileQrPanel selfProfile={qrModalProfile} onBack={() => setQrModalProfile(null)} onClose={() => setQrModalProfile(null)} />
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <ProfileLinkEditor {...bindProfileLinkEditor(sources)} />
      {(settingsPanelOpen || settingsDrawerLoaded) && <SettingsDrawer
        fromProfile={sources.page.editingOwnProfile}
        isOpen={settingsPanelOpen}
        isDesktop={isDesktop}
        onTransitionComplete={handleSettingsTransitionComplete}
        onClose={closeSettingsPanel}
        selfProfile={selfProfile}
        setSelfProfile={setSelfProfile}
        dataSaver={sources.page.dataSaver}
        liveBackgroundSettings={liveBackgroundLayerSettings}
        onUpdateLiveBackgroundSettings={handleSettingsThemeUpdate}
        uiAccentStyle={uiAccentStyle}
        panelThemeStyle={leftSidebarThemeStyle}
        mobileChatOpen={mobileChatOpen}
        uploadMediaFile={uploadSettingsMedia}
        clearChatMemoryCaches={clearChatMemoryCaches}
        setChatListMenuOpen={setChatListMenuOpen}
        requestedSettingsParam={requestedSettingsParam}
        onProfileMoonsExit={finishProfileMoonsExit}
        moonsFromProfile={moonsFromProfile}
        walletOwnerId={walletOwnerId}
        selfStoryGroup={selfStoryGroup}
        animateStoryRing={animateSelfStoryRing}
        onOpenStory={openSettingsStory}
      />}
      {(avatarViewerOpen || avatarViewerMounted) ? <AvatarMediaViewerModal
        open={avatarViewerOpen}
        onClose={() => setAvatarViewerData(null)}
        mediaUrl={avatarViewerData?.mediaUrl}
        title={avatarViewerData?.title ?? ""}
        subtitle={avatarViewerData?.subtitle}
        timestamp={avatarViewerData?.timestamp}
        showUploadTimestamp={avatarViewerData?.showUploadTimestamp}
        fallbackText={avatarViewerData?.fallbackText}
        onDelete={isOwnAvatarViewer ? handleDeleteOwnAvatar : undefined}
        isDeleting={deletingAvatar}
        zIndex={350}
      /> : null}
      <SecretChatInfoDialog open={secretChatInfoOpen} onOpenChange={setSecretChatInfoOpen} desktop={isDesktop} panelStyle={chatProfileModalThemeStyle} />
      {(collectibleOpen || collectibleMounted) ? <CollectibleUsernameModal
        isOpen={collectibleOpen}
        username={ownProfileSurface.collectibleUsername ?? collectibleModalUsername}
        onClose={() => ownProfileSurface.collectibleUsername ? ownProfileSurface.setCollectibleUsername(null) : setCollectibleModalUsername(null)}
        showToast={showAppToast}
        isSelf={Boolean(ownProfileSurface.collectibleUsername || (profileData && profileData.id === selfId))}
        ownerName={ownProfileSurface.collectibleUsername ? ownProfileSurface.profile?.displayName : contactExists && contactDraftDisplayName ? contactDraftDisplayName : profileData?.displayName}
        ownerAvatarUrl={ownProfileSurface.collectibleUsername ? ownProfileSurface.profile?.avatarUrl : profileData?.avatarUrl}
        ownerLink={ownProfileSurface.collectibleUsername ? ownProfileSurface.profile?.link : profileData?.link}
      /> : null}
    </>
  );
}
