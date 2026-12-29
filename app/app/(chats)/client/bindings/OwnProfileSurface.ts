import type { ComponentProps } from "react";
import type { DesktopDetailsPanel } from "../DesktopDetailsPanel";
import type { MobileUserProfile } from "../MobileUserProfile";
import type { OwnProfileSurfaceModel } from "../controllers/useOwnProfileSurface";

const emptyMedia: [] = [];
const noop = () => undefined;
type MobileProps = ComponentProps<typeof MobileUserProfile>;
type DesktopProps = NonNullable<ComponentProps<typeof DesktopDetailsPanel>["details"]>;

/** Keep private identity and own navigation separate from the displayed chat's details. */
function ownProfileFields(surface: OwnProfileSurfaceModel) {
  return {
    profileData: surface.profile,
    walletOwnerId: surface.profile?.id,
    moonViewerId: undefined,
    moonVisitorLink: undefined,
    profileSubView: surface.subView,
    setProfileSubView: surface.setSubView,
    profileNavDirection: surface.direction,
    profileScrollTop: surface.scrollTop,
    handleProfileScroll: surface.handleScroll,
    profileActiveTab: surface.tab,
    setProfileActiveTab: surface.setTab,
    profileLoading: false,
    profileError: null,
    profileIsBot: false,
    profileIsSaved: false,
    profileIsEclipse: false,
    profileHasWallpaper: false,
    contactExists: false,
    contactDraftDisplayName: "",
    profileMoreOpen: false,
    setProfileMoreOpen: noop,
    setCollectibleModalUsername: surface.setCollectibleUsername,
    profileMediaVisible: false,
    profileMediaSummary: "",
    chatSharedFilesList: emptyMedia,
    chatSharedVoiceList: emptyMedia,
    chatSharedLinksList: emptyMedia,
    chatSharedMusicList: emptyMedia,
    chatSharedMediaList: emptyMedia,
  };
}

export function bindOwnDesktopProfile(base: DesktopProps, surface: OwnProfileSurfaceModel): DesktopProps {
  return {
    ...base,
    ...ownProfileFields(surface),
    ownProfile: true,
    desktopDetailsPanelOpen: surface.open,
    setDesktopDetailsPanelOpen: surface.setOpen,
    setInspectedDetailsEntity: noop,
    effectiveDetailsChatType: "direct",
    inspectedDetailsEntity: surface.profile ? { type: "direct", link: surface.profile.link } : null,
    activeChat: null,
    groupSubView: null,
    channelSubView: null,
    profileHeaderStatusText: base.t("В сети"),
  };
}

export function bindOwnMobileProfile(base: MobileProps, surface: OwnProfileSurfaceModel): MobileProps {
  return {
    ...base,
    ...ownProfileFields(surface),
    profileModalOpen: surface.open,
    setProfileModalOpen: surface.setOpen,
    contactMessage: null,
    profileHeaderStatusText: base.t("В сети"),
  };
}
