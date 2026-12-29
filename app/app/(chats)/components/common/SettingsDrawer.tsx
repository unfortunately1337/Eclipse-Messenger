"use client";
import { withArtworkCrop, type ArtworkSelection } from "@/lib/artwork-crop";
import { ArtworkFileInput } from "./ArtworkFileInput";
import { ProfileBannerBackdrop } from "./ProfileBannerBackdrop";
import { LiquidSwitch, LiquidSwitchIndicator } from "@/components/ui/liquid-switch";
import { ProfileDescriptionField, ProfileUsernameField } from "./ProfileInfoFields";
import { AppearanceThemeSelector } from "./AppearanceThemeSelector";
import { ProfileEditorBanner } from "./ProfileEditorBanner";
import { GlassMoon } from "./GlassMoon";
import { useMoonBalance } from "@/lib/client/use-moon-balance";
import { useTheme } from "next-themes";
import { appearancePresetOrder } from "@/lib/client/appearance-preset-order";
import { MediaUploadTransition } from "@/components/ui/media-upload-transition";
import { getReplyLineColor } from "@/lib/reply-colors";
import { cacheBreakdown, clearLocalCacheUsage, formatCacheBytes, readLocalCacheUsage, type CacheCategory, type CacheUsage } from "@/lib/client/local-cache-usage";
import { translate as t } from "@/lib/i18n/translate";
import { parseSessionDevice } from "@/lib/session-device";
import { useTranslation, useLanguage } from "@/components/LocaleProvider";

import { preload } from "react-dom";
import { Dialog } from "radix-ui";
import { EmojiStatusControl } from "@/components/EmojiStatusControl";
import { PanelNavigation } from "./PanelNavigation";
import { PanelPresenceFrame, PanelPresenceScrim } from "./PanelPresence";
import { useSettingsHistory } from "@/lib/client/use-settings-history";
import { usePanelEscape } from "@/lib/client/use-panel-escape";
import { VerifiedTitle } from "./VerifiedTitle";
import { BsPeopleFill } from "react-icons/bs";
import { FaLock, FaKey, FaMinus } from "react-icons/fa";
import { FaPlus, FaRegFolder } from "react-icons/fa6";
import { MessageBubbleTail } from "./MessageBubbles";
import { getMessageTailColor } from "@/lib/message-surface";
import { getUiAccentTokensByPreset } from "@/lib/client/theme-accent";

import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef, ChangeEvent, CSSProperties, ReactNode } from "react";

import { motion, AnimatePresence, useReducedMotion, type TargetAndTransition } from "framer-motion";
import { ownProfileEditorMotion, NAVIGATION_TRANSITION, PANEL_SUBVIEW_VARIANTS, PANEL_TRANSITION, anchoredMenuMotion, panelOverlayMotion, accountPanelMotion } from "@/lib/client/panel-motion";
import { schedulePanelIdle } from "@/lib/client/panel-work";
import { usePanelDirection } from "@/lib/client/use-panel-direction";
import {
  ArrowLeft, Trash, Trash2, Download, Camera, Music, LogOut, KeySquare, X,
  Mail, Lock, ChevronRight, ChevronDown, User, Laptop, Tablet, Monitor, Check,
  Bell, Database, Settings, Pencil, MoreVertical, Palette,
  Sliders, RefreshCw, Sparkles, AlertCircle,
  Smartphone, Globe, ShieldAlert, CheckCircle2, Image as ImageIcon,
  Fingerprint, KeyRound, MonitorSmartphone, Ban, Copy, Gem, Crown, Zap, Star, BadgeCheck,
  Send, CreditCard, Search, ImagePlus
} from "lucide-react";
import { TbShieldLock as ShieldLock } from "react-icons/tb";
import { MdOutlinePrivacyTip, MdOutlineDevices, MdEdit, MdDelete, MdEmail } from "react-icons/md";
import { IoEyeOff, IoLogoWindows, IoPhonePortrait } from "react-icons/io5";
import { PiQrCodeBold as QrCode } from "react-icons/pi";
import { FaLinux } from "react-icons/fa";
import { RiMacbookLine } from "react-icons/ri";

import { cn } from "@/lib/utils";
import ownProfileEditorStyles from "./OwnProfileEditor.module.css";
import { matchingPrivacyExceptionCandidates, privacyExceptionCandidates, visibleSavedPrivacyExceptions, type PrivacyAcquaintance, type PrivacyExceptionCandidate } from "./privacy-exception-candidates";
import { StorageUsageRing } from "./StorageUsageRing";
import sessionDetailStyles from "./SessionDetailDialog.module.css";
import { changePasswordWithE2EBackup } from "@/lib/client/e2e-password-change";
import { apiRequest } from "@/lib/client/http";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { MediaAvatar, MediaBanner, isRealMediaAvatar } from "@/components/ui/media";
import dynamic from "next/dynamic";
import { StyledQrCode } from "@/components/StyledQrCode";
import { showAppToast } from "@/lib/client/app-toast";
import { broadcastSelfProfileUpdated } from "@/lib/client/local-updates";
import { StoryAvatarRing } from "../story/StoryAvatarRing";
import { ConfirmationSheet } from "@/components/ui/confirmation-sheet";
import { compressImageFile } from "@/lib/client/media-compression";

import {
  type SettingsPanelView,
  type SettingsProfileDetails,
  type SettingsEditDraft,
  type SettingsPrivacyState,
  type SettingsPrivacyUser,
  type SettingsPrivacyDetail,
  type SettingsSessionItem,
  type SelfProfile,
  type LiveBackgroundSettings
} from "../../types";

import {
  DEFAULT_SETTINGS_PRIVACY,
  SETTINGS_PRIVACY_DETAIL_TITLES,
  SETTINGS_LIVE_PRESETS
} from "../../constants";

import {
  deriveSettingsDeviceName,
  deriveSettingsOS,
  deriveSettingsBrowser,
  formatSettingsSessionTime
} from "../../helpers";

import ProfileQrPanel, { preloadProfileQrPanel } from "@/components/ProfileQrPanel";
import { ProfileMusicCaption } from "./ProfileMusicCaption";
import { ProfileMoonBalance } from "./ProfileMoonBalance";
import { LottieSticker, preloadLottieSticker } from "./LottieSticker";
import { SettingsPasswordChallenge } from "./SettingsPasswordChallenge";
import { fetchStickerAnimationData } from "@/lib/client/stickers";
import { MessageStatusTicks } from "./MessageStatus";
import { ChatThemeCard } from "./ChatThemeCard";
import { HorizontalThemeStrip } from "./HorizontalThemeStrip";
import { ThemeCardActions } from "./ThemeCardActions";
import { ReplyQuote } from "./ReplyQuote";
import { DEFAULT_CUSTOM_CHAT_THEME, customThemeMessageBackground, customThemeChatBackground, customThemeTextColor, customThemeReactionSurface } from "@/lib/client/custom-chat-theme";

import { THEME_BACKDROP_MAP, THEME_DOODLE_GRADIENT_MAP, THEME_SVG_MAP, THEME_SOLID_COLOR_MAP } from "./TelegramDoodleWallpaper";
import {
  PROFILE_GRADIENT_PRESETS,
  getEffectiveProfileGradient,
  getEffectiveProfileAccentColor,
  getDefaultProfilePresetId,
  getDefaultProfileGradient,
  isMediaBackgroundUrl
} from "@/lib/profile-gradients";

const settingsSubViewVariants = PANEL_SUBVIEW_VARIANTS;
const loadThemeEditor = () => import("./CustomChatThemeEditor");
const loadSessionScanner = () => import("./SessionQrScanner");
const panelLoading = () => <div className="grid min-h-40 flex-1 place-items-center"><Spinner className="size-5 text-zinc-400" /></div>;
const CustomChatThemeEditor = dynamic(() => loadThemeEditor().then(module => module.CustomChatThemeEditor), { ssr: false, loading: panelLoading });
const SessionQrScanner = dynamic(loadSessionScanner, { ssr: false, loading: panelLoading });
const SettingsFolders = dynamic(() => import("./SettingsFolders").then(module => module.SettingsFolders), { ssr: false, loading: panelLoading });
const SettingsMoons = dynamic(() => import("./SettingsMoons").then(module => module.SettingsMoons), { ssr: false, loading: panelLoading });
const ProfileMusicEditor = dynamic(() => import("./ProfileMusicEditor").then(module => module.ProfileMusicEditor), { ssr: false, loading: panelLoading });
const TotpDisableScreen = dynamic(() => import("./TotpDisableScreen").then(module => module.TotpDisableScreen), { ssr: false, loading: panelLoading });
const EmailChangePanel = dynamic(() => import("./EmailChangePanel").then(module => module.EmailChangePanel), { ssr: false, loading: panelLoading });
const AvatarMediaViewerModal = dynamic(() => import("./AvatarMediaViewerModal").then(module => module.AvatarMediaViewerModal), { ssr: false, loading: () => null });
const CollectibleUsernameModal = dynamic(() => import("./CollectibleUsernameModal").then(module => module.CollectibleUsernameModal), { ssr: false, loading: () => null });

function maskSettingsEmail(email?: string | null): string {
  const at = email?.lastIndexOf("@") ?? -1;
  return email && at > 0 ? `${email[0]}***${email.slice(at)}` : "";
}


function ToggleSwitch({
  ariaLabel,
  checked,
  onChange,
  disabled,
}: {
  ariaLabel?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const t = useTranslation();
  return (
    <LiquidSwitch
      checked={checked}
      onChange={onChange}
      ariaLabel={ariaLabel}
      disabled={disabled}
    />
  );
}

function SettingsRadioIndicator({ selected }: { selected: boolean }) {
  const t = useTranslation();
  return (
    <span
      className={cn(
        "grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border-2 transition-all duration-200",
        selected
          ? "border-[color:var(--ui-accent-solid,#38bdf8)]"
          : "border-white/20"
      )}
    >
      <span
        className={cn(
          "h-2.5 w-2.5 rounded-full transition-transform duration-200",
          selected
            ? "scale-100 bg-[var(--ui-accent-solid,#38bdf8)]"
            : "scale-0 bg-transparent"
        )}
      />
    </span>
  );
}

function SixDigitCodeInput({
  value,
  onChange,
  onComplete,
  disabled,
  error,
}: {
  value: string;
  onChange: (val: string) => void;
  onComplete?: () => void;
  disabled?: boolean;
  error?: boolean;
}) {
  const t = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const digits = value.split("");

  return (
    <div
      onClick={() => inputRef.current?.focus()}
      className="relative flex flex-col items-center cursor-pointer select-none py-1"
    >
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        value={value}
        onChange={(e) => {
          const clean = e.target.value.replace(/\D/g, "").slice(0, 6);
          onChange(clean);
          if (clean.length === 6 && onComplete) {
            setTimeout(() => onComplete(), 60);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && value.length === 6 && onComplete) {
            e.preventDefault();
            onComplete();
          }
        }}
        disabled={disabled}
        className="absolute inset-0 opacity-0 pointer-events-auto cursor-pointer"
        autoFocus
      />

      <div className="flex items-center gap-2 sm:gap-2.5">
        {[0, 1, 2, 3, 4, 5].map((index) => {
          const digit = digits[index] || "";
          const isFocused = value.length === index;
          const isLastAndFull = index === 5 && value.length === 6;

          return (
            <React.Fragment key={index}>
              {index === 3 ? (
                <span className="text-zinc-600 font-bold select-none px-0.5">—</span>
              ) : null}
              <div
                className={cn(
                  "h-12 w-10 sm:w-11 rounded-[14px] bg-white/[0.05] border flex items-center justify-center font-mono text-[20px] font-bold text-white transition-all select-none",
                  error
                    ? "border-red-500/50 bg-red-500/10 text-red-300"
                    : isFocused || isLastAndFull
                    ? "border-white/40 ring-2 ring-white/10 bg-white/[0.1] scale-105"
                    : digit
                    ? "border-white/[0.16] bg-white/[0.08]"
                    : "border-white/[0.08]"
                )}
              >
                {digit ? (
                  <span className="animate-in zoom-in-50 duration-100">{digit}</span>
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-white/20" />
                )}
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

function PrivacySection({
  title,
  children,
  card = true,
}: {
  title: string;
  children: ReactNode;
  card?: boolean;
}) {
  const t = useTranslation();
  return (
    <section className="space-y-1.5">
      <p className="px-2 pb-0.5 text-[12px] font-semibold uppercase tracking-wider text-zinc-400">{t(title)}</p>
      {card ? (
        <div className="overflow-hidden rounded-[20px] bg-white/[0.04] p-1.5 shadow-md space-y-1">
          {children}
        </div>
      ) : (
        <div className="space-y-1">
          {children}
        </div>
      )}
    </section>
  );
}

function PrivacyExceptionIcon({ mark }: { mark?: "allow" | "deny" }) {
  const Mark = mark === "allow" ? Check : mark === "deny" ? X : null;
  return (
    <span aria-hidden="true" className="inline-flex items-end gap-0.5">
      <BsPeopleFill size={22} />
      {Mark && <Mark size={11} strokeWidth={2.75} />}
    </span>
  );
}

function PrivacyExceptionRow({ user, added, disabled, onClick }: {
  user: SettingsPrivacyUser;
  added: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const t = useTranslation();
  const label = added ? t("Удалить из исключений") : t("Добавить в исключения");
  return (
    <div className="flex min-h-[56px] items-center gap-3 px-3 py-2">
      <MediaAvatar
        src={user.avatarUrl ?? undefined}
        alt={user.displayName || user.link}
        className="size-9 shrink-0 rounded-full"
        fallbackText={(user.displayName || user.link || "?").slice(0, 1)}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14.5px] font-medium text-zinc-100">{user.displayName || user.link}</p>
        {user.link ? <p className="truncate text-[12px] text-zinc-400">@{user.link}</p> : null}
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        title={label}
        aria-label={label}
        className={cn(
          "grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-transparent transition-colors disabled:cursor-default disabled:opacity-50",
          added ? "text-zinc-400 hover:text-red-400" : "text-[color:var(--ui-accent-text,currentColor)] hover:brightness-125",
        )}
      >
        {added ? <FaMinus aria-hidden size={14} /> : <FaPlus aria-hidden size={15} />}
      </button>
    </div>
  );
}

function PrivacyNavigationRow({
  icon,
  label,
  value,
  onClick,
  disabled,
  showChevron = true,
}: {
  icon?: ReactNode;
  label: string;
  value: string;
  onClick: () => void;
  disabled?: boolean;
  showChevron?: boolean;
}) {
  const t = useTranslation();
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="mx-1 w-[calc(100%-8px)] rounded-[14px] flex min-h-[48px] items-center gap-3.5 px-3 py-2 text-left transition-colors hover:bg-white/[0.08] active:scale-[0.99] cursor-pointer disabled:opacity-50"
    >
      {icon ? (
        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center text-zinc-300">
          {icon}
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium text-zinc-100">{t(label)}</span>
        {value ? <span className="block mt-0.5 text-[13px] text-zinc-400 leading-normal">{value}</span> : null}
      </div>
      {showChevron ? <ChevronRight size={17} className="shrink-0 text-zinc-500" /> : null}
    </button>
  );
}

function PrivacyToggleRow({
  icon: Icon,
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  icon?: any;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (val: boolean) => void;
  disabled?: boolean;
}) {
  const t = useTranslation();
  return (
    <div className="mx-1 w-[calc(100%-8px)] rounded-[14px] flex min-h-[48px] items-center justify-between gap-3.5 px-3 py-2 text-left transition-colors hover:bg-white/[0.06]">
      {Icon ? (
        <span className="grid h-9 w-9 shrink-0 place-items-center text-zinc-300">
          <Icon size={22} />
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium text-zinc-100">{t(label)}</span>
        {description ? <span className="block mt-0.5 text-[12px] text-zinc-400 leading-normal">{t(description)}</span> : null}
      </div>
      <ToggleSwitch ariaLabel={t(label)} checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  );
}

function getSessionDeviceIconComponent(userAgent?: string | null) {
  switch (parseSessionDevice(userAgent).kind) {
    case "iphone":
    case "ipod":
    case "android":
    case "windows-phone":
    case "apple-mobile":
      return IoPhonePortrait;
    case "ipad":
      return Tablet;
    case "windows":
      return IoLogoWindows;
    case "linux":
      return FaLinux;
    case "mac":
    case "apple-desktop":
    case "chromeos":
      return RiMacbookLine;
    default:
      return MonitorSmartphone;
  }
}

function SettingsSessionIcon({ userAgent }: { userAgent?: string | null }) {
  const t = useTranslation();
  const Icon = getSessionDeviceIconComponent(userAgent);
  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-white/[0.06] text-zinc-200 border-0 outline-none">
      <Icon size={20} />
    </span>
  );
}

function SettingsSessionIconLarge({ userAgent }: { userAgent?: string | null }) {
  const t = useTranslation();
  const Icon = getSessionDeviceIconComponent(userAgent);
  return <Icon size={32} className="text-zinc-200" />;
}

function formatSessionIp(ip?: string | null) {
  const recorded = ip?.trim();
  return recorded && recorded.toLowerCase() !== "unknown" ? recorded : t("Неизвестен");
}

export type SettingsDrawerProps = {
  fromProfile?: boolean;
  isOpen: boolean;
  isDesktop?: boolean;
  onTransitionComplete?: () => void;
  onClose: () => void;
  selfProfile?: SelfProfile | null;
  setSelfProfile?: React.Dispatch<React.SetStateAction<SelfProfile | null>>;
  settingsProfileDetails?: SettingsProfileDetails | null;
  setSettingsProfileDetails?: React.Dispatch<React.SetStateAction<SettingsProfileDetails | null>>;
  moonsFromProfile?: boolean;
  onProfileMoonsExit?: () => void;
  walletOwnerId?: string;
  settingsPanelView?: SettingsPanelView;
  setSettingsPanelView?: React.Dispatch<React.SetStateAction<SettingsPanelView>>;
  settingsEditDraft?: SettingsEditDraft;
  setSettingsEditDraft?: React.Dispatch<React.SetStateAction<SettingsEditDraft>>;
  settingsPrivacy?: SettingsPrivacyState;
  setSettingsPrivacy?: React.Dispatch<React.SetStateAction<SettingsPrivacyState>>;
  settingsPrivacyDetail?: SettingsPrivacyDetail | null;
  setSettingsPrivacyDetail?: React.Dispatch<React.SetStateAction<SettingsPrivacyDetail | null>>;
  settingsSessions?: SettingsSessionItem[];
  settingsCurrentSessionId?: string | null;
  settingsSessionsLoading?: boolean;
  settingsEndingSessionId?: string | null;
  settingsLogoutLoading?: boolean;
  logoutFromSettings?: () => Promise<void>;
  saveSettingsProfile?: () => Promise<void>;
  uploadSettingsAvatar?: (selection: ArtworkSelection) => Promise<void>;
  settingsAvatarUploading?: boolean;
  settingsProfileSaving?: boolean;
  loadSettingsPrivacy?: () => Promise<void>;
  updateSettingsPrivacy?: (partial: Partial<SettingsPrivacyState>) => Promise<void>;
  loadSettingsSessions?: () => Promise<void>;
  endSettingsSession?: (id: string) => Promise<void>;
  loadSettingsTotp?: () => Promise<void>;
  toggleSettingsTotp?: () => Promise<void>;
  settingsTotpEnabled?: boolean;
  settingsTotpLoading?: boolean;
  settingsTotpQrUrl?: string | null;
  uiAccentStyle?: CSSProperties;
  dataSaver?: { enabled: boolean; change: (enabled: boolean) => void };
  liveBackgroundSettings?: LiveBackgroundSettings;
  onUpdateLiveBackgroundSettings?: (settings: Partial<LiveBackgroundSettings>) => void;
  mobileChatOpen?: boolean;
  uploadMediaFile?: any;
  clearChatMemoryCaches?: any;
  setChatListMenuOpen?: any;
  requestedSettingsParam?: string | null;
};

export const SettingsDrawer = React.memo(function SettingsDrawer(props: any) {
  const t = useTranslation();
  const { locale, setLocale } = useLanguage();
  const reducedMotion = useReducedMotion();
  const profileEditorBack = useRef<HTMLButtonElement>(null);
  const profileEditorOpener = useRef<HTMLElement | null>(null);
  const blockedProfilePanels = useRef(new Set<HTMLElement>());
  const restoreProfileInteraction = React.useCallback(() => {
    for (const panel of blockedProfilePanels.current) panel.inert = false;
    blockedProfilePanels.current.clear();
  }, []);
  useLayoutEffect(() => restoreProfileInteraction, [restoreProfileInteraction]);
  const editorMotion = React.useMemo(() => ownProfileEditorMotion(reducedMotion), [reducedMotion]);
  const fromProfile = Boolean(props.fromProfile);
  const showCustomThemeEditor = () => { setSettingsPanelView("custom-theme"); };
  const { isOpen, isDesktop, onClose, selfProfile, uiAccentStyle, selfStoryGroup, onOpenStory, animateStoryRing } = props;
  useLayoutEffect(() => {
    const findEditorTrigger = () => [...document.querySelectorAll<HTMLElement>("[data-own-profile-panel] [data-own-profile-edit]")]
      .find(button => button.offsetWidth > 0);
    if (isOpen) {
      if (fromProfile) {
        profileEditorOpener.current = findEditorTrigger() ?? profileEditorOpener.current;
        profileEditorBack.current?.focus({ preventScroll: true });
        for (const panel of document.querySelectorAll<HTMLElement>("[data-own-profile-panel]")) {
          if (!panel.inert) { panel.inert = true; blockedProfilePanels.current.add(panel); }
        }
      }
      return;
    }
    const opener = profileEditorOpener.current;
    if (!opener && blockedProfilePanels.current.size === 0) return;
    let frame = 0;
    const cover = document.querySelector("[data-own-profile-editor]");
    const restore = () => {
      frame = requestAnimationFrame(() => {
        if (document.querySelector("[data-own-profile-editor]")) return;
        profileEditorOpener.current = null;
        restoreProfileInteraction();
        (opener?.isConnected && opener.offsetWidth > 0 ? opener : findEditorTrigger())?.focus({ preventScroll: true });
      });
    };
    const observer = cover?.parentElement ? new MutationObserver(() => {
      if (cover.isConnected && cover.hasAttribute("data-own-profile-editor")) return;
      observer?.disconnect();
      restore();
    }) : null;
    if (observer && cover?.parentElement) {
      observer.observe(cover.parentElement, { childList: true });
      observer.observe(cover, { attributes: true, attributeFilter: ["data-own-profile-editor"] });
    } else restore();
    return () => { observer?.disconnect(); cancelAnimationFrame(frame); };
  }, [isOpen, fromProfile, isDesktop, restoreProfileInteraction]);
  const [internalPanelView, setInternalPanelView] = useState<SettingsPanelView>("main");
  const [selectedSessionDetail, setSelectedSessionDetail] = useState<SettingsSessionItem | null>(null);
  const [sessionDetailOpen, setSessionDetailOpen] = useState(false);
  const sessionDetailOpener = useRef<HTMLButtonElement>(null);
  const sessionDetailHeading = useRef<HTMLHeadingElement>(null);
  const openSessionDetail = (session: SettingsSessionItem, opener: HTMLButtonElement) => {
    sessionDetailOpener.current = opener;
    setSelectedSessionDetail(session);
    setSessionDetailOpen(true);
  };
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [endingAllSessions, setEndingAllSessions] = useState(false);
  const [confirmEndAllSessions, setConfirmEndAllSessions] = useState(false);
  const [collectibleModalUsername, setCollectibleModalUsername] = useState<string | null>(null);
  const [passwordVerified, setPasswordVerified] = useState(false);
  const passwordVerifiedTimerRef = useRef<number | null>(null);
  const grantPasswordVerification = useCallback(() => {
    setPasswordVerified(true);
    if (passwordVerifiedTimerRef.current !== null) window.clearTimeout(passwordVerifiedTimerRef.current);
    passwordVerifiedTimerRef.current = window.setTimeout(() => {
      passwordVerifiedTimerRef.current = null;
      setPasswordVerified(false);
    }, 5 * 60 * 1000);
  }, []);
  const clearPasswordVerification = useCallback(() => {
    if (passwordVerifiedTimerRef.current !== null) {
      window.clearTimeout(passwordVerifiedTimerRef.current);
      passwordVerifiedTimerRef.current = null;
    }
    setPasswordVerified(false);
  }, []);
  useEffect(() => () => {
    if (passwordVerifiedTimerRef.current !== null) window.clearTimeout(passwordVerifiedTimerRef.current);
  }, []);
  const [disablePasswordInput, setDisablePasswordInput] = useState("");
  const [disablePasswordError, setDisablePasswordError] = useState<string | null>(null);
  const [disablePasswordLoading, setDisablePasswordLoading] = useState(false);
  const [showDisablePasswordText, setShowDisablePasswordText] = useState(false);
  // The shortcut is already in Moons on the first render, even when this
  // drawer stayed mounted after a previous visit to Settings.
  const moonsFromProfile = Boolean(props.moonsFromProfile);
  const settingsPanelView = moonsFromProfile ? "moons" : props.fromProfile ? "edit" : props.settingsPanelView ?? internalPanelView;
  const walletOwner = "walletOwnerId" in props ? props.walletOwnerId : selfProfile?.id;
  const moonBalance = useMoonBalance(isOpen, walletOwner);
  const privacyOwnerRef = useRef<string | undefined>(walletOwner);
  privacyOwnerRef.current = walletOwner;
  const [moonPrivacyOwner, setMoonPrivacyOwner] = useState<string>();
  const moonPrivacyReady = Boolean(walletOwner && moonPrivacyOwner === walletOwner && !props.updateSettingsPrivacy);
  const formattedMoons = useMemo(
    () => moonBalance.balance === null ? "—" : new Intl.NumberFormat(locale).format(moonBalance.balance),
    [locale, moonBalance.balance],
  );
  const setSettingsPanelView = props.setSettingsPanelView ?? setInternalPanelView;

  useEffect(() => {
    if (!isOpen) return;
    if (settingsPanelView === "chats") return schedulePanelIdle(() => { void loadThemeEditor().catch(() => {}); });
    if (settingsPanelView === "sessions") return schedulePanelIdle(() => { void loadSessionScanner().catch(() => {}); });
  }, [isOpen, settingsPanelView]);

  useEffect(() => {
    if (isOpen && settingsPanelView === "security-totp-disable") return;
    setDisablePasswordInput("");
    setDisablePasswordError(null);
    setShowDisablePasswordText(false);
  }, [isOpen, settingsPanelView, selfProfile?.id]);

  useEffect(() => {
    if (!isOpen || !["privacy", "security", "security-totp", "security-password"].includes(settingsPanelView)) return;
    return schedulePanelIdle(() => {
      preload("/gifs/lock-key.gif", { as: "image", fetchPriority: "low" });
      if (settingsPanelView !== "security-totp") return;
      void preloadLottieSticker("/tgs/two-factor-setup-intro.tgs").catch(() => {});
      void preloadLottieSticker("/tgs/two-factor-setup-done.tgs").catch(() => {});
    });
  }, [isOpen, settingsPanelView]);

  const [showAvatarViewer, setShowAvatarViewer] = useState(false);
  const [avatarViewerMounted, setAvatarViewerMounted] = useState(false);
  const [collectibleMounted, setCollectibleMounted] = useState(false);
  useEffect(() => { if (showAvatarViewer) setAvatarViewerMounted(true); }, [showAvatarViewer]);
  useEffect(() => { if (collectibleModalUsername) setCollectibleMounted(true); }, [collectibleModalUsername]);
  const [deletingAvatar, setDeletingAvatar] = useState(false);
  const [internalTotpUri, setInternalTotpUri] = useState<string | null>(null);
  const [internalTotpSecret, setInternalTotpSecret] = useState<string | null>(null);
  const latestSelectedGradientRef = useRef<string | null | undefined>(undefined);
  const gradientSaveTimerRef = useRef<NodeJS.Timeout | null>(null);

  const [localThemePreset, setLocalThemePreset] = useState<LiveBackgroundSettings["neatPreset"]>(props.liveBackgroundSettings?.neatPreset ?? "none");
  const { resolvedTheme: appearanceTheme } = useTheme();
  const appearancePresets = useMemo(() => appearancePresetOrder(SETTINGS_LIVE_PRESETS, appearanceTheme === "light"), [appearanceTheme]);
  const themePresetTimerRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    setLocalThemePreset(props.liveBackgroundSettings?.neatPreset ?? "none");
  }, [props.liveBackgroundSettings?.neatPreset]);
  useEffect(() => () => {
    if (themePresetTimerRef.current) clearTimeout(themePresetTimerRef.current);
  }, []);
  const handleSelectThemePreset = useCallback((presetId: LiveBackgroundSettings["neatPreset"]) => {
    setLocalThemePreset(presetId);
    if (themePresetTimerRef.current) clearTimeout(themePresetTimerRef.current);
    themePresetTimerRef.current = null;
    React.startTransition(() => props.onUpdateLiveBackgroundSettings?.({ neatPreset: presetId, customThemeEnabled: false }));
  }, [props.onUpdateLiveBackgroundSettings]);

  const [internalEditDraft, setInternalEditDraft] = useState<SettingsEditDraft>({
    displayName: selfProfile?.displayName ?? "",
    link: selfProfile?.link ?? "",
    description: selfProfile?.description ?? "",
    avatarUrl: selfProfile?.avatarUrl ?? null,
    backgroundUrl: selfProfile?.backgroundUrl ?? null,
    musicUrl: selfProfile?.musicUrl ?? null,
    musicTitle: selfProfile?.musicTitle ?? "",
    musicAuthor: selfProfile?.musicAuthor ?? "",
    musicCoverUrl: selfProfile?.musicCoverUrl ?? null,
    usernameHidden: Boolean(selfProfile?.usernameHidden),
  });

  useEffect(() => {
    return () => {
      if (gradientSaveTimerRef.current) {
        clearTimeout(gradientSaveTimerRef.current);
        const target = latestSelectedGradientRef.current;
        if (target !== undefined) {
          apiRequest("/api/settings/profile", {
            method: "PATCH",
            body: JSON.stringify({ backgroundUrl: target }),
          }).catch(() => {});
        }
      }
    };
  }, []);

  useEffect(() => {
    if (selfProfile && (!isOpen || settingsPanelView !== "edit")) {
      setInternalEditDraft({
        displayName: selfProfile.displayName ?? "",
        link: selfProfile.link ?? "",
        description: selfProfile.description ?? "",
        avatarUrl: selfProfile.avatarUrl ?? null,
        backgroundUrl: selfProfile.backgroundUrl ?? null,
        musicUrl: selfProfile.musicUrl ?? null,
        musicTitle: selfProfile.musicTitle ?? "",
        musicAuthor: selfProfile.musicAuthor ?? "",
        musicCoverUrl: selfProfile.musicCoverUrl ?? null,
        usernameHidden: Boolean(selfProfile.usernameHidden),
      });
    }
  }, [selfProfile, settingsPanelView, isOpen]);

  useEffect(() => {
    if (!isOpen || props.fromProfile || moonsFromProfile) return;
    if (props.requestedSettingsParam) {
      const validViews: SettingsPanelView[] = ["main", "folders", "edit", "privacy", "security", "security-totp", "security-password", "security-email", "chats", "sessions", "qr", "scan-qr", "storage", "language"];
      if (validViews.includes(props.requestedSettingsParam as SettingsPanelView)) {
        setSettingsPanelView(props.requestedSettingsParam as SettingsPanelView);
      }
    }
  }, [isOpen, props.requestedSettingsParam, props.fromProfile, moonsFromProfile, setSettingsPanelView]);

  const handleOpenEditProfile = () => {
    if (selfProfile) {
      setInternalEditDraft({
        displayName: selfProfile.displayName ?? "",
        link: selfProfile.link ?? "",
        description: selfProfile.description ?? "",
        avatarUrl: selfProfile.avatarUrl ?? null,
        backgroundUrl: selfProfile.backgroundUrl ?? null,
        musicUrl: selfProfile.musicUrl ?? null,
        musicTitle: selfProfile.musicTitle ?? "",
        musicAuthor: selfProfile.musicAuthor ?? "",
        musicCoverUrl: selfProfile.musicCoverUrl ?? null,
        usernameHidden: Boolean(selfProfile.usernameHidden),
      });
    }
    setSettingsPanelView("edit");
  };

  const settingsEditDraft = props.settingsEditDraft ?? internalEditDraft;
  const setSettingsEditDraft = props.setSettingsEditDraft ?? setInternalEditDraft;

  const [internalPrivacy, setInternalPrivacy] = useState<SettingsPrivacyState>(DEFAULT_SETTINGS_PRIVACY);
  const settingsPrivacy = props.settingsPrivacy ?? internalPrivacy;
  const [internalPrivacyDetail, setInternalPrivacyDetail] = useState<SettingsPrivacyDetail | null>(null);
  const settingsPrivacyDetail = props.settingsPrivacyDetail ?? internalPrivacyDetail;
  const setSettingsPrivacyDetail = props.setSettingsPrivacyDetail ?? setInternalPrivacyDetail;

  const [internalSessions, setInternalSessions] = useState<SettingsSessionItem[]>([]);
  const [internalCurrentSessionId, setInternalCurrentSessionId] = useState<string | null>(null);
  const [internalSessionsLoading, setInternalSessionsLoading] = useState(false);
  const [internalEndingSessionId, setInternalEndingSessionId] = useState<string | null>(null);
  const sessionsRequestIdRef = useRef(0);
  const sessionsAccountIdRef = useRef(selfProfile?.id);
  useEffect(() => {
    if (sessionsAccountIdRef.current === selfProfile?.id) return;
    sessionsAccountIdRef.current = selfProfile?.id;
    sessionsRequestIdRef.current++;
    setInternalSessions([]); setInternalCurrentSessionId(null); setInternalSessionsLoading(false);
    setSelectedSessionDetail(null); setSessionsError(null);
  }, [selfProfile?.id]);

  const settingsSessions = props.settingsSessions ?? internalSessions;
  const settingsCurrentSessionId = props.settingsCurrentSessionId ?? internalCurrentSessionId;
  const settingsSessionsLoading = props.settingsSessionsLoading ?? internalSessionsLoading;
  const settingsEndingSessionId = endingAllSessions ? "all" : props.settingsEndingSessionId ?? internalEndingSessionId;

  const isSessionOnline = useCallback((session?: SettingsSessionItem | null) => {
    if (!session) return false;
    if (session.id === settingsCurrentSessionId) return true;
    const lastSeen = session.lastSeenAt || session.createdAt;
    if (!lastSeen) return false;
    const lastSeenMs = Date.parse(lastSeen);
    if (Number.isNaN(lastSeenMs)) return false;
    // Considered online if activity was within the last 3 minutes (180,000 ms)
    return Date.now() - lastSeenMs < 3 * 60 * 1000;
  }, [settingsCurrentSessionId]);

  const [internalTotpEnabled, setInternalTotpEnabled] = useState(false);
  const [internalTotpLoading, setInternalTotpLoading] = useState(false);
  const [internalTotpQrUrl, setInternalTotpQrUrl] = useState<string | null>(null);
  const [totpCodeInput, setTotpCodeInput] = useState("");
  const [totpError, setTotpError] = useState<string | null>(null);

  const settingsTotpEnabled = props.settingsTotpEnabled ?? internalTotpEnabled;
  const settingsTotpLoading = props.settingsTotpLoading ?? internalTotpLoading;
  const settingsTotpQrUrl = props.settingsTotpQrUrl ?? internalTotpQrUrl;

  const [settingsSecurityPanel, setSettingsSecurityPanel] = useState<"main" | "totp" | "password" | "email" | null>(null);
  const settingsDepth = settingsPanelView === "main" ? 0
    : settingsPanelView === "security-totp-disable" || settingsPrivacyDetail === "lastSeenExceptions" ? 3
    : settingsPrivacyDetail || settingsSecurityPanel || ["security-totp", "security-password", "security-email", "scan-qr", "custom-theme"].includes(settingsPanelView) ? 2 : 1;
  const settingsNavDirection = usePanelDirection(settingsDepth, `${settingsPanelView}-${settingsPrivacyDetail ?? settingsSecurityPanel ?? "root"}`);
  const emailChanged = useRef(false);
  const emailPanelVariants = {
    ...settingsSubViewVariants,
    exit: (direction: "forward" | "backward") => emailChanged.current
      ? { transform: "translateX(-100%)", transition: NAVIGATION_TRANSITION }
      : (settingsSubViewVariants.exit as (direction: string) => TargetAndTransition)(direction),
  };
  const [settingsMoreOpen, setSettingsMoreOpen] = useState(false);
  const [settingsMusicUploading, setSettingsMusicUploading] = useState(false);
  const [settingsCoverUploading, setSettingsCoverUploading] = useState(false);
  const [settingsBackgroundUploading, setSettingsBackgroundUploading] = useState(false);
  const [showLogoutConfirmModal, setShowLogoutConfirmModal] = useState(false);

  const [oldPasswordInput, setOldPasswordInput] = useState("");
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [confirmPasswordInput, setConfirmPasswordInput] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const [internalAvatarUploading, setInternalAvatarUploading] = useState(false);
  const settingsAvatarUploading = props.settingsAvatarUploading ?? internalAvatarUploading;
  const [internalProfileSaving, setInternalProfileSaving] = useState(false);
  const settingsProfileSaving = props.settingsProfileSaving ?? internalProfileSaving;

  const settingsAvatarInputRef = useRef<HTMLInputElement>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);
  const musicCoverInputRef = useRef<HTMLInputElement>(null);
  const backgroundInputRef = useRef<HTMLInputElement>(null);

  const pendingUploadsRef = useRef<{
    avatar?: Promise<string | null>;
    music?: Promise<string | null>;
    musicCover?: Promise<string | null>;
    background?: Promise<string | null>;
  }>({});

  const linkDraft = (settingsEditDraft?.link ?? "").trim().replace(/^@+/, "").toLowerCase();
  const currentLink = (selfProfile?.link ?? "").trim().replace(/^@+/, "").toLowerCase();
  const isLinkChanged = linkDraft !== currentLink;
  const linkRegexValid = /^[a-z][a-z0-9_]{2,30}[a-z0-9]$/.test(linkDraft);
  const linkInvalid = isLinkChanged && (!linkDraft || linkDraft.length < 4 || !linkRegexValid);
  const nameInvalid = !settingsEditDraft?.displayName?.trim();
  const settingsEditInvalid = Boolean(nameInvalid || linkInvalid);
  const isAnyMediaUploading = Boolean(
    settingsAvatarUploading ||
    settingsMusicUploading ||
    settingsCoverUploading ||
    settingsBackgroundUploading
  );

  // Internal API Fetchers
  const [exceptionKind, setExceptionKind] = useState<"presence" | "callAllow" | "callDeny">("presence");
  const exceptionIds: string[] = exceptionKind === "presence" ? settingsPrivacy.presenceExceptionUserIds || [] : exceptionKind === "callAllow" ? settingsPrivacy.callAllowUserIds || [] : settingsPrivacy.callDenyUserIds || [];
  const exceptionUsers: SettingsPrivacyUser[] = exceptionKind === "presence" ? settingsPrivacy.presenceExceptionUsers || [] : (settingsPrivacy.callExceptionUsers || []).filter((user: SettingsPrivacyUser) => exceptionIds.includes(user.id));
  const [exceptionSearchQuery, setExceptionSearchQuery] = useState("");
  const exceptionSearchInput = useRef<HTMLInputElement>(null);
  const [exceptionDirectoryRequest, setExceptionDirectoryRequest] = useState(0);
  const [exceptionDirectory, setExceptionDirectory] = useState<{
    ownerId: string; request: number; candidates: PrivacyExceptionCandidate[]; failed?: boolean;
  } | null>(null);
  const exceptionOwnerId: string | undefined = selfProfile?.id;
  const loadedExceptionDirectory = exceptionDirectory?.ownerId === exceptionOwnerId && exceptionDirectory?.request === exceptionDirectoryRequest
    ? exceptionDirectory : null;
  const exceptionCandidates = loadedExceptionDirectory?.candidates ?? [];
  const exceptionCandidatesLoading = Boolean(exceptionOwnerId && !loadedExceptionDirectory);
  const selectedExceptions = visibleSavedPrivacyExceptions(exceptionUsers, exceptionCandidates, exceptionOwnerId);
  const exceptionResults = matchingPrivacyExceptionCandidates(exceptionCandidates, exceptionIds, exceptionSearchQuery);
  const exceptionListMotion = {
    initial: { height: 0, opacity: 0 },
    animate: { height: "auto", opacity: 1 },
    exit: { height: 0, opacity: 0 },
    transition: { ...PANEL_TRANSITION, duration: reducedMotion ? 0 : 0.2 },
  };

  const loadPrivacyInternal = async (signal?: AbortSignal) => {
    const owner = walletOwner;
    setMoonPrivacyOwner(undefined);
    try {
      if (props.loadSettingsPrivacy) {
        await props.loadSettingsPrivacy();
      } else {
        const res = await apiRequest<SettingsPrivacyState & { userId?: string }>("/api/settings/privacy", { method: "GET", signal });
        if (res && !signal?.aborted && privacyOwnerRef.current === owner && (!owner || res.userId === owner)) {
          setInternalPrivacy({
            ...DEFAULT_SETTINGS_PRIVACY,
            ...res,
            presenceExceptionUsers: res.presenceExceptionUsers || [],
          });
          if (owner && typeof res.showMoonBalance === "boolean") setMoonPrivacyOwner(owner);
        }
      }
    } catch (err) {
      if (!signal?.aborted) console.error("Failed to load privacy settings:", err);
    }
  };

  const privacySavingRef = useRef(false);
  const [privacySaving, setPrivacySaving] = useState(false);
  const updatePrivacyInternal = async (partial: Partial<SettingsPrivacyState>) => {
    const owner = walletOwner;
    const publication = typeof partial.showMoonBalance === "boolean";
    if (privacySavingRef.current || (publication && !moonPrivacyReady)) return;
    privacySavingRef.current = true; setPrivacySaving(true);
    const previous = settingsPrivacy;
    const updated = { ...settingsPrivacy, ...partial };
    // Publication is shown as enabled only after the authenticated server confirms it.
    if (!publication) {
      setInternalPrivacy(updated);
      if (props.setSettingsPrivacy) props.setSettingsPrivacy(updated);
    }
    try {
      if (props.updateSettingsPrivacy) {
        await props.updateSettingsPrivacy(partial);
      } else {
        const res = await apiRequest<SettingsPrivacyState & { userId?: string }>("/api/settings/privacy", {
          method: "PATCH",
          body: JSON.stringify(publication ? { showMoonBalance: partial.showMoonBalance, expectedUserId: owner } : partial),
        });
        if (privacyOwnerRef.current !== owner || (owner && res?.userId !== owner)) return;
        if (res) {
          setInternalPrivacy((prev) => ({
            ...prev,
            ...res,
            presenceExceptionUsers: res.presenceExceptionUsers ?? prev.presenceExceptionUsers,
          }));
          if (props.setSettingsPrivacy) {
            props.setSettingsPrivacy((prev: SettingsPrivacyState) => ({
              ...prev,
              ...res,
              presenceExceptionUsers: res.presenceExceptionUsers ?? prev.presenceExceptionUsers,
            }));
          }
        }
      }
    } catch (err) {
      if (privacyOwnerRef.current === owner) {
        if (!publication) {
          setInternalPrivacy(previous);
          props.setSettingsPrivacy?.(previous);
        }
        showAppToast({ type: "error", title: err instanceof Error ? err.message : t("Не удалось сохранить настройки") });
      }
    } finally { privacySavingRef.current = false; setPrivacySaving(false); }
  };
  const openExceptionsSubView = (kind: "presence" | "callAllow" | "callDeny" = "presence") => {
    setExceptionKind(kind);
    setExceptionSearchQuery("");
    setSettingsPrivacyDetail("lastSeenExceptions");
    setExceptionDirectoryRequest(request => request + 1);
  };

  useEffect(() => {
    if (!isOpen || settingsPrivacyDetail !== "lastSeenExceptions" || !exceptionOwnerId) return;
    const request = exceptionDirectoryRequest;
    const controller = new AbortController();
    void apiRequest<{ contacts: PrivacyAcquaintance[] }>("/api/contacts?acquaintances=true", { signal: controller.signal })
      .then(({ contacts }) => {
        if (!controller.signal.aborted) setExceptionDirectory({
          ownerId: exceptionOwnerId,
          request,
          candidates: privacyExceptionCandidates(contacts || [], exceptionOwnerId),
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setExceptionDirectory({ ownerId: exceptionOwnerId, request, candidates: [], failed: true });
      });
    return () => controller.abort();
  }, [isOpen, settingsPrivacyDetail, exceptionOwnerId, exceptionDirectoryRequest]);

  const addException = async (user: SettingsPrivacyUser) => {
    if (exceptionIds.includes(user.id)) return;
    const { id, displayName, link, avatarUrl } = user;
    const entry = { id, displayName, link, avatarUrl };
    if (exceptionKind !== "presence") {
      const key = exceptionKind === "callAllow" ? "callAllowUserIds" : "callDenyUserIds";
      const other = exceptionKind === "callAllow" ? "callDenyUserIds" : "callAllowUserIds";
      await updatePrivacyInternal({
        [key]: [...exceptionIds, user.id],
        [other]: (settingsPrivacy[other] || []).filter((id: string) => id !== user.id),
        callExceptionUsers: [...(settingsPrivacy.callExceptionUsers || []).filter((item: SettingsPrivacyUser) => item.id !== user.id), entry],
      });
      return;
    }
    await updatePrivacyInternal({
      presenceExceptionUserIds: [...exceptionIds, user.id],
      presenceExceptionUsers: [...exceptionUsers, entry],
    });
  };

  const removeExceptionDirectly = async (userId: string) => {
    if (exceptionKind !== "presence") {
      const key = exceptionKind === "callAllow" ? "callAllowUserIds" : "callDenyUserIds";
      await updatePrivacyInternal({ [key]: (settingsPrivacy[key] || []).filter((id: string) => id !== userId) });
      return;
    }
    await updatePrivacyInternal({ presenceExceptionUserIds: (settingsPrivacy.presenceExceptionUserIds || []).filter((id: string) => id !== userId), presenceExceptionUsers: (settingsPrivacy.presenceExceptionUsers || []).filter((user: SettingsPrivacyUser) => user.id !== userId) });
  };

  const loadSessionsInternal = async () => {
    const requestId = ++sessionsRequestIdRef.current;
    try {
      setSessionsError(null);
      if (props.loadSettingsSessions) {
        await props.loadSettingsSessions();
      } else {
        setInternalSessionsLoading(true);
        const res = await apiRequest<{ currentSessionId: string; sessions: SettingsSessionItem[] }>("/api/settings/sessions", { method: "GET" });
        if (res && requestId === sessionsRequestIdRef.current) {
          setInternalSessions(res.sessions || []);
          setSelectedSessionDetail(previous => previous ? res.sessions.find(session => session.id === previous.id) ?? null : null);
          setInternalCurrentSessionId(res.currentSessionId || null);
        }
      }
    } catch (err) {
      if (requestId === sessionsRequestIdRef.current) setSessionsError(err instanceof Error ? err.message : t("Не удалось загрузить устройства. Попробуйте снова."));
    } finally {
      if (requestId === sessionsRequestIdRef.current) setInternalSessionsLoading(false);
    }
  };

  const endSessionInternal = async (id: string) => {
    if (id === settingsCurrentSessionId || sessionsAccountIdRef.current !== selfProfile?.id) return false;
    const accountId = selfProfile?.id;
    sessionsRequestIdRef.current++;
    setInternalSessionsLoading(false);
    try {
      setSessionsError(null);
      if (props.endSettingsSession) {
        await props.endSettingsSession(id);
      } else {
        setInternalEndingSessionId(id);
        await apiRequest("/api/settings/sessions", {
          method: "DELETE",
          body: JSON.stringify({ sessionId: id }),
        });
        if (sessionsAccountIdRef.current !== accountId) return false;
        sessionsRequestIdRef.current++;
        setInternalSessionsLoading(false);
        setInternalSessions((prev: any) => prev.filter((s: any) => s.id !== id));
      }
      return true;
    } catch (err) {
      if (sessionsAccountIdRef.current === accountId) setSessionsError(err instanceof Error ? err.message : t("Не удалось завершить сеанс. Попробуйте снова."));
      return false;
    } finally {
      setInternalEndingSessionId(null);
    }
  };

  const endAllOtherSessionsInternal = async () => {
    if (endingAllSessions || settingsEndingSessionId) return;
    setConfirmEndAllSessions(false);
    setEndingAllSessions(true);
    const others = settingsSessions.filter((s: any) => s.id !== settingsCurrentSessionId);
    try { for (const s of others) if (!await endSessionInternal(s.id)) break; }
    finally { setEndingAllSessions(false); }
  };

  const loadTotpInternal = async () => {
    try {
      if (props.loadSettingsTotp) {
        await props.loadSettingsTotp();
      } else {
        setInternalTotpLoading(true);
        const res = await apiRequest<{ enabled: boolean }>("/api/settings/totp", { method: "GET" });
        if (res) setInternalTotpEnabled(res.enabled);
      }
    } catch (err) {
      console.error("Failed to load TOTP:", err);
    } finally {
      setInternalTotpLoading(false);
    }
  };

  const totpSetupInFlightRef = useRef(false);

  const startTotpSetupInternal = useCallback(async () => {
    if (totpSetupInFlightRef.current) return;
    totpSetupInFlightRef.current = true;
    try {
      await Promise.resolve();
      setInternalTotpLoading(true);
      setTotpError(null);
      const res = await apiRequest<{ qrDataUrl: string; manualKey?: string; uri?: string }>("/api/settings/totp", { method: "PATCH" });
      if (res?.qrDataUrl) {
        setInternalTotpQrUrl(res.qrDataUrl);
      }
      if (res?.uri) {
        setInternalTotpUri(res.uri);
      }
      if (res?.manualKey) {
        setInternalTotpSecret(res.manualKey);
      }
    } catch (err: unknown) {
      const apiErr = err as { status?: number; message?: string } | null;
      if (apiErr?.status === 403 && apiErr?.message === "Подтвердите текущий пароль ещё раз") {
        clearPasswordVerification();
        setTotpError(null);
      } else if (apiErr?.status === 400 && apiErr?.message === "2FA уже включена") {
        setInternalTotpEnabled(true);
        setTotpError(null);
      } else {
        const message = apiErr?.message || "Не удалось сгенерировать QR-код";
        setTotpError(message);
        showAppToast({ type: "error", title: t(message) });
      }
    } finally {
      totpSetupInFlightRef.current = false;
      setInternalTotpLoading(false);
    }
  }, [clearPasswordVerification, t]);

  useEffect(() => {
    if (
      isOpen &&
      settingsPanelView === "security-totp" &&
      passwordVerified &&
      !settingsTotpEnabled &&
      !settingsTotpQrUrl &&
      !internalTotpUri &&
      !totpError
    ) {
      const timer = window.setTimeout(() => { void startTotpSetupInternal(); }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen, settingsPanelView, passwordVerified, settingsTotpEnabled, settingsTotpQrUrl, internalTotpUri, totpError, startTotpSetupInternal]);

  const confirmTotpCodeInternal = async () => {
    if (!totpCodeInput.trim() || totpCodeInput.trim().length !== 6) return;
    try {
      setInternalTotpLoading(true);
      setTotpError(null);
      await apiRequest("/api/settings/totp", {
        method: "POST",
        body: JSON.stringify({ code: totpCodeInput.trim() }),
      });
      setInternalTotpEnabled(true);
      setInternalTotpQrUrl(null);
      setTotpCodeInput("");
    } catch (err: unknown) {
      const apiErr = err as { message?: string } | null;
      showAppToast({ type: "error", title: t(apiErr?.message || "Неверный код подтверждения") });
    } finally {
      setInternalTotpLoading(false);
    }
  };

  const disableTotpInternal = async () => {
    if (!totpCodeInput.trim() || totpCodeInput.trim().length !== 6) return;
    try {
      setInternalTotpLoading(true);
      setTotpError(null);
      await apiRequest("/api/settings/totp", {
        method: "DELETE",
        body: JSON.stringify({ code: totpCodeInput.trim() }),
      });
      setInternalTotpEnabled(false);
      setTotpCodeInput("");
    } catch (err: unknown) {
      const apiErr = err as { message?: string } | null;
      showAppToast({ type: "error", title: t(apiErr?.message || "Неверный код 2FA") });
    } finally {
      setInternalTotpLoading(false);
    }
  };

  const finishTotpPasswordVerification = () => {
    setTotpError(null);
    grantPasswordVerification();
    if (!settingsTotpEnabled && !settingsTotpQrUrl) void startTotpSetupInternal();
  };

  const handleDisableTotpWithPassword = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!disablePasswordInput) return;
    try {
      setDisablePasswordLoading(true);
      setDisablePasswordError(null);
      await apiRequest("/api/settings/totp", {
        method: "DELETE",
        body: JSON.stringify({ password: disablePasswordInput }),
      });
      setInternalTotpEnabled(false);
      setSettingsPanelView("privacy");
      setDisablePasswordInput("");
      setShowDisablePasswordText(false);
      setInternalTotpQrUrl(null);
    } catch (err: unknown) {
      const apiErr = err as { message?: string } | null;
      showAppToast({ type: "error", title: t(apiErr?.message || "Неверный пароль") });
    } finally {
      setDisablePasswordLoading(false);
    }
  };

  const changePasswordInternal = async () => {
    if (!oldPasswordInput || !newPasswordInput || !confirmPasswordInput) {
      setPasswordError(t("Заполните все поля"));
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordError(t("Новые пароли не совпадают"));
      return;
    }
    if (newPasswordInput.length < 10) {
      setPasswordError(t("Новый пароль должен содержать не менее 10 символов"));
      return;
    }
    try {
      setPasswordLoading(true);
      setPasswordError(null);
      setPasswordSuccess(null);
      await changePasswordWithE2EBackup(oldPasswordInput, newPasswordInput, confirmPasswordInput);
      setPasswordSuccess(t("Пароль успешно изменен!"));
      setOldPasswordInput("");
      setNewPasswordInput("");
      setConfirmPasswordInput("");
    } catch (err: any) {
      setPasswordError(err?.message || t("Не удалось изменить пароль"));
    } finally {
      setPasswordLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    return schedulePanelIdle(() => {
      if (settingsPanelView === "main" && settingsSessions.length === 0) {
        void loadSessionsInternal();
      }
      if (settingsPanelView === "security" || settingsPanelView === "security-totp") void loadTotpInternal();
      if (settingsPanelView === "sessions") void loadSessionsInternal();
      });
  }, [isOpen, settingsPanelView]);

  useEffect(() => {
    if (!isOpen || settingsPanelView !== "privacy") return;
    const request = new AbortController();
    void loadPrivacyInternal(request.signal);
    return () => request.abort();
  }, [isOpen, settingsPanelView, walletOwner]);

  useEffect(() => {
    if (!isOpen || settingsPanelView !== "sessions") return;
    const refresh = () => { if (!document.hidden) void loadSessionsInternal(); };
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 120_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("eclipse:sessions-changed", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); window.removeEventListener("eclipse:sessions-changed", refresh); };
  }, [isOpen, settingsPanelView]);

  const settingsViewTitle: Record<SettingsPanelView, string> = {
    language: t("Язык"),
    main: t("Настройки"),
    edit: t("Изменить профиль"),
    privacy: t("Приватность и безопасность"),
    security: t("Безопасность"),
    "security-totp": t("2FA Аутентификация"),
    "security-totp-disable": t("Отключить 2FA"),
    "security-password": t("Смена пароля"),
    "security-email": t("Смена почты"),
    folders: t("Папки с чатами"),
    chats: t("Оформление"),
    sessions: t("Устройства"),
    qr: t("Мой QR-код"),
    "scan-qr": t("Сканировать QR-код"),
    storage: t("Данные и память"),
    moons: t("Луны"),

    "custom-theme": t("Своя тема"),
  };

  const settingsPanelTitle =
    settingsPanelView === "privacy" && settingsPrivacyDetail === "lastSeenExceptions"
      ? exceptionKind === "callAllow" ? t("Всегда разрешать") : exceptionKind === "callDeny" ? t("Никогда не разрешать") : settingsPrivacy.lastSeenVisibility === "all"
        ? t("Никогда не показывать")
        : settingsPrivacy.lastSeenVisibility === "none"
          ? t("Всегда показывать")
          : t("Исключения")
      : settingsPanelView === "privacy" && settingsPrivacyDetail
      ? t(SETTINGS_PRIVACY_DETAIL_TITLES[settingsPrivacyDetail] || "Настройка")
      : settingsPanelView === "security" && settingsSecurityPanel
      ? settingsSecurityPanel === "totp"
        ? t("Двухфакторная авторизация")
        : settingsSecurityPanel === "password"
        ? t("Смена пароля")
        : t("Почта")
      : (settingsViewTitle as any)[settingsPanelView] || "";

  const settingsMainItems = [
    { label: t("Приватность и безопасность"), icon: MdOutlinePrivacyTip, view: "privacy" as SettingsPanelView },
    { label: t("Оформление"), icon: Palette, view: "chats" as SettingsPanelView },
    { label: t("Папки с чатами"), icon: FaRegFolder, view: "folders" as SettingsPanelView },
    { label: t("Данные и память"), icon: Database, view: "storage" as SettingsPanelView },
    { label: t("Устройства"), icon: MdOutlineDevices, view: "sessions" as SettingsPanelView },
    { label: t("Язык"), icon: Globe, view: "language" as SettingsPanelView },
  ];
  const moonItems = [
    { label: t("Луны"), icon: GlassMoon, view: "moons" },
  ] as const;

  const [internalLoggingOut, setInternalLoggingOut] = useState(false);
  const loggingOut = Boolean(props.settingsLogoutLoading ?? internalLoggingOut);

  const logoutFromSettings = props.logoutFromSettings ?? (async () => {
    try {
      const data = await apiRequest<{ redirectTo?: string; switchedToRemaining?: boolean }>("/api/auth/logout", { method: "POST" });
      try {
        window.sessionStorage.clear();
        window.localStorage.removeItem("eclipse:connected-accounts");
        if (typeof props.clearChatMemoryCaches === "function") {
          props.clearChatMemoryCaches();
        }
        if (!data?.switchedToRemaining) {
          window.localStorage.removeItem("eclipse:active-user-id");
          window.localStorage.removeItem("eclipse:cache:self-profile:last:v2");
          document.cookie = "eclipse.active_user_id=; path=/; max-age=0; SameSite=Lax";
        }
      } catch {}
      const nextRedirect = typeof data?.redirectTo === "string" && /^\/(?!\/)/.test(data.redirectTo) ? data.redirectTo : "/login";
      window.location.href = nextRedirect;
    } catch {
      setInternalLoggingOut(false);
    }
  });

  // Storage & Cache State (Telegram style)
  const [storageTotalBytes, setStorageTotalBytes] = useState(0);
  const [storageLoading, setStorageLoading] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [storageCleaning, setStorageCleaning] = useState(false);
  const [cleaningProgressModal, setCleaningProgressModal] = useState(false);
  const [cleaningProgressPercent, setCleaningProgressPercent] = useState(0);
  const [storageCategories, setStorageCategories] = useState([
    { id: "other" as CacheCategory, label: "Другое", percent: 0, bytes: 0, color: "#f59e0b", checked: true },
    { id: "video" as CacheCategory, label: "Видео", percent: 0, bytes: 0, color: "#3b82f6", checked: true },
    { id: "stickers" as CacheCategory, label: "Стикеры", percent: 0, bytes: 0, color: "#8b5cf6", checked: true },
    { id: "photos" as CacheCategory, label: "Фотографии", percent: 0, bytes: 0, color: "#06b6d4", checked: true },
    { id: "audio" as CacheCategory, label: "Аудио", percent: 0, bytes: 0, color: "#f97316", checked: true },
  ]);
  const applyStorageUsage = useCallback((usage: CacheUsage) => {
    const rows = cacheBreakdown(usage.entries);
    setStorageTotalBytes(rows.reduce((sum, row) => sum + row.bytes, 0));
    setStorageCategories(previous => previous.map(category => ({ ...category, ...rows.find(row => row.id === category.id)! })));
  }, []);

  // Load real storage usage when entering the storage panel
  useEffect(() => {
    if (!isOpen || settingsPanelView !== "storage") return;
    let isMounted = true;
    setStorageLoading(true);
    setStorageError(false);
    (async () => {
      try {
        const usage = await readLocalCacheUsage();
        if (isMounted) applyStorageUsage(usage);
      } catch (e) {
        if (isMounted) setStorageError(true);
        console.error("Storage estimation error", e);
      } finally {
        if (isMounted) setStorageLoading(false);
      }
    })();
    // Preload Utya duck animation so modal renders instantly
    void fetchStickerAnimationData("/stickers/utyan-cache.json").catch(() => {});
    return () => { isMounted = false; };
  }, [isOpen, settingsPanelView, applyStorageUsage]);

  const selectedStorageSize = storageCategories
    .filter((c) => c.checked)
    .reduce((acc, c) => acc + c.bytes, 0);

  async function handleCleanStorageCache() {
    if (storageCleaning) return;
    setStorageCleaning(true);
    setCleaningProgressPercent(0);
    const progressTimer = window.setTimeout(() => setCleaningProgressModal(true), 150);

    try {
      setCleaningProgressPercent(5);

      const usage = await readLocalCacheUsage();
      setCleaningProgressPercent(30);
      const freedBytes = await clearLocalCacheUsage(usage, new Set(storageCategories.filter(category => category.checked).map(category => category.id)));
      setCleaningProgressPercent(80);
      applyStorageUsage(await readLocalCacheUsage());

      setCleaningProgressPercent(100);
      window.clearTimeout(progressTimer);
      setCleaningProgressModal(false);

      showAppToast({
        title: t("Кэш очищен"),
        description: t("Освобождено {0} на устройстве.", { 0: formatCacheBytes(freedBytes, locale) }),
        type: "success",
      });

    } catch {
      try { applyStorageUsage(await readLocalCacheUsage()); } catch { setStorageError(true); }
      setCleaningProgressModal(false);
      showAppToast({
        title: t("Ошибка"),
        description: t("Не удалось полностью очистить кэш."),
        type: "error",
      });
    } finally {
      window.clearTimeout(progressTimer);
      setCleaningProgressModal(false);
      setStorageCleaning(false);
    }
  }

  const saveSettingsProfile = props.saveSettingsProfile ?? (async () => {
    try {
      setInternalProfileSaving(true);

      // 1. Wait for any active uploads in flight concurrently so blob: URLs are replaced with the uploaded server URLs
      let effectiveAvatar = settingsEditDraft?.avatarUrl;
      let effectiveMusic = settingsEditDraft?.musicUrl;
      let effectiveMusicCover = settingsEditDraft?.musicCoverUrl;
      let effectiveBackground = settingsEditDraft?.backgroundUrl;

      const [finalAv, finalMus, finalCov, finalBg] = await Promise.all([
        pendingUploadsRef.current.avatar ? pendingUploadsRef.current.avatar.catch(() => null) : Promise.resolve(null),
        pendingUploadsRef.current.music ? pendingUploadsRef.current.music.catch(() => null) : Promise.resolve(null),
        pendingUploadsRef.current.musicCover ? pendingUploadsRef.current.musicCover.catch(() => null) : Promise.resolve(null),
        pendingUploadsRef.current.background ? pendingUploadsRef.current.background.catch(() => null) : Promise.resolve(null),
      ]);

      if (finalAv) effectiveAvatar = finalAv;
      if (finalMus) effectiveMusic = finalMus;
      if (finalCov) effectiveMusicCover = finalCov;
      if (finalBg) effectiveBackground = finalBg;

      const sanitizeUrl = (url: string | null | undefined, fallback: string | null | undefined) => {
        if (!url || typeof url !== "string") return null;
        if (url.startsWith("blob:")) return fallback ?? null;
        return url;
      };

      const finalAvatar = sanitizeUrl(effectiveAvatar, selfProfile?.avatarUrl);
      const finalMusic = sanitizeUrl(effectiveMusic, selfProfile?.musicUrl);
      const finalCover = sanitizeUrl(effectiveMusicCover, selfProfile?.musicCoverUrl);
      const finalBackground = sanitizeUrl(effectiveBackground, selfProfile?.backgroundUrl);

      const payload = {
        displayName: settingsEditDraft.displayName?.trim() || selfProfile?.displayName || "User",
        link: settingsEditDraft.link?.trim() || selfProfile?.link || "user",
        description: settingsEditDraft.description !== undefined ? (settingsEditDraft.description?.trim() || null) : (selfProfile?.description ?? null),
        avatarUrl: finalAvatar,
        backgroundUrl: finalBackground !== undefined ? finalBackground : (selfProfile?.backgroundUrl ?? null),
        musicUrl: finalMusic,
        musicTitle: settingsEditDraft.musicTitle !== undefined ? (settingsEditDraft.musicTitle?.trim() || null) : (selfProfile?.musicTitle ?? null),
        musicAuthor: settingsEditDraft.musicAuthor !== undefined ? (settingsEditDraft.musicAuthor?.trim() || null) : (selfProfile?.musicAuthor ?? null),
        musicCoverUrl: finalCover,
        usernameHidden: Boolean(settingsEditDraft.usernameHidden),
      };

      const res = await apiRequest<any>("/api/settings/profile", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });

      if (res) {
        if (props.setSelfProfile) {
          props.setSelfProfile((prev: any) => prev ? { ...prev, ...res } : prev);
        }
        setInternalEditDraft((prev) => ({ ...prev, ...res }));
        try {
          if (typeof window !== "undefined" && res.id) {
            const cacheKey = `eclipse:cache:self-profile:${res.id}`;
            const lastKey = `eclipse:cache:self-profile:last:v2`;
            const snapshot = { savedAt: Date.now(), me: res };
            window.localStorage.setItem(cacheKey, JSON.stringify(snapshot));
            window.localStorage.setItem(lastKey, res.id);
          }
          broadcastSelfProfileUpdated(res);
        } catch {}

        showAppToast({
          title: t("Профиль успешно сохранен"),
          type: "success",
        });
        if (props.fromProfile) onClose();
        else setSettingsPanelView("main");
      }
    } catch (err: any) {
      console.error("Save profile error:", err);
      showAppToast({
        title: t("Ошибка при сохранении профиля"),
        description: err?.message || t("Не удалось сохранить профиль"),
        type: "error",
      });
    } finally {
      setInternalProfileSaving(false);
    }
  });

  const uploadSettingsAvatar = props.uploadSettingsAvatar ?? (async ({ file: rawFile, crop }: ArtworkSelection) => {
    const prevAvatar = settingsEditDraft?.avatarUrl ?? selfProfile?.avatarUrl ?? null;
    const isVideo = rawFile.type.startsWith("video/") || /\.(mp4|webm|mov|m4v|ogv|ogg)$/i.test(rawFile.name);
    const kind = isVideo ? "video" : "image";
    const objectUrl = URL.createObjectURL(rawFile);
    const previewUrl = withArtworkCrop(objectUrl + (isVideo ? "#avatar.mp4" : ""), crop);
    setSettingsEditDraft((prev: any) => ({ ...prev, avatarUrl: previewUrl }));
    setInternalAvatarUploading(true);

    const doUpload = async (): Promise<string | null> => {
      try {
        let uploadedUrl = "";
        if (props.uploadMediaFile) {
          const res = await props.uploadMediaFile(rawFile, kind);
          uploadedUrl = res?.url ?? "";
        } else {
          const formData = new FormData();
          formData.append("file", rawFile);
          formData.append("kind", kind);
          const res = await apiRequest<{ id: string; url: string }>("/api/media", { method: "POST", body: formData });
          uploadedUrl = res?.url ?? "";
        }
        if (uploadedUrl) {
          const selectedUrl = withArtworkCrop(uploadedUrl, crop);
          setSettingsEditDraft((prev: any) => ({ ...prev, avatarUrl: selectedUrl }));
          return selectedUrl;
        } else {
          setSettingsEditDraft((prev: any) => ({ ...prev, avatarUrl: prevAvatar }));
          return null;
        }
      } catch (err) {
        console.error("Avatar upload failed:", err);
        setSettingsEditDraft((prev: any) => ({ ...prev, avatarUrl: prevAvatar }));
        showAppToast({
          title: t("Не удалось загрузить аватар"),
          description: err instanceof Error ? err.message : undefined,
          type: "error",
        });
        return null;
      } finally {
        setInternalAvatarUploading(false);
        URL.revokeObjectURL(objectUrl);
      }
    };

    const promise = doUpload();
    pendingUploadsRef.current.avatar = promise;
    await promise;
  });

  const uploadSettingsMusic = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const cleanFileName = file.name.replace(/\.[^/.]+$/, "").trim() || t("Аудиозапись");
    const previewUrl = URL.createObjectURL(file);
    const prevDraft = settingsEditDraft;
    setSettingsEditDraft((prev: any) => ({
      ...prev,
      musicUrl: previewUrl,
      musicTitle: prev?.musicTitle?.trim() ? prev.musicTitle : cleanFileName,
      musicAuthor: prev?.musicAuthor?.trim() ? prev.musicAuthor : t("Аудиозапись"),
    }));
    setSettingsMusicUploading(true);

    const doUpload = async (): Promise<string | null> => {
      try {
        let uploadedUrl = "";
        if (props.uploadMediaFile) {
          const res = await props.uploadMediaFile(file, "audio");
          uploadedUrl = res?.url ?? "";
        } else {
          const formData = new FormData();
          formData.append("file", file);
          formData.append("kind", "audio");
          const res = await apiRequest<{ id: string; url: string }>("/api/media", {
            method: "POST",
            body: formData,
          });
          uploadedUrl = res?.url ?? "";
        }
        if (uploadedUrl) {
          setSettingsEditDraft((prev: any) => ({
            ...prev,
            musicUrl: uploadedUrl,
          }));
          showAppToast({
            title: t("Трек загружен"),
            description: t("Нажмите «Сохранить», чтобы применить изменения в профиле."),
            type: "success",
          });
          return uploadedUrl;
        } else {
          setSettingsEditDraft((prev: any) => ({
            ...prev,
            musicUrl: prevDraft?.musicUrl ?? null,
            musicTitle: prevDraft?.musicTitle ?? "",
            musicAuthor: prevDraft?.musicAuthor ?? "",
          }));
          return null;
        }
      } catch (err) {
        console.error("Music upload failed:", err);
        setSettingsEditDraft((prev: any) => ({
          ...prev,
          musicUrl: prevDraft?.musicUrl ?? null,
          musicTitle: prevDraft?.musicTitle ?? "",
          musicAuthor: prevDraft?.musicAuthor ?? "",
        }));
        showAppToast({
          title: t("Не удалось загрузить трек"),
          description: err instanceof Error ? err.message : undefined,
          type: "error",
        });
        return null;
      } finally {
        setSettingsMusicUploading(false);
        if (musicInputRef.current) {
          musicInputRef.current.value = "";
        }
      }
    };

    const promise = doUpload();
    pendingUploadsRef.current.music = promise;
    await promise;
  };

  const uploadSettingsMusicCover = async (e: ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    const prevCover = settingsEditDraft?.musicCoverUrl ?? null;
    const previewUrl = URL.createObjectURL(rawFile);
    setSettingsEditDraft((prev: any) => ({
      ...prev,
      musicCoverUrl: previewUrl,
    }));
    setSettingsCoverUploading(true);

    const doUpload = async (): Promise<string | null> => {
      try {
        let fileToUpload = rawFile;
        try {
          const compressed = await compressImageFile(rawFile, { maxWidth: 400, maxHeight: 400, quality: 0.85 });
          fileToUpload = compressed.file;
        } catch {}

        let uploadedUrl = "";
        if (props.uploadMediaFile) {
          const res = await props.uploadMediaFile(fileToUpload, "image");
          uploadedUrl = res?.url ?? "";
        } else {
          const formData = new FormData();
          formData.append("file", fileToUpload);
          formData.append("kind", "image");
          const res = await apiRequest<{ id: string; url: string }>("/api/media", {
            method: "POST",
            body: formData,
          });
          uploadedUrl = res?.url ?? "";
        }
        if (uploadedUrl) {
          setSettingsEditDraft((prev: any) => ({
            ...prev,
            musicCoverUrl: uploadedUrl,
          }));
          return uploadedUrl;
        } else {
          setSettingsEditDraft((prev: any) => ({
            ...prev,
            musicCoverUrl: prevCover,
          }));
          return null;
        }
      } catch (err) {
        console.error("Music cover upload failed:", err);
        setSettingsEditDraft((prev: any) => ({
          ...prev,
          musicCoverUrl: prevCover,
        }));
        showAppToast({
          title: t("Не удалось загрузить обложку"),
          description: err instanceof Error ? err.message : undefined,
          type: "error",
        });
        return null;
      } finally {
        setSettingsCoverUploading(false);
        if (musicCoverInputRef.current) {
          musicCoverInputRef.current.value = "";
        }
      }
    };

    const promise = doUpload();
    pendingUploadsRef.current.musicCover = promise;
    await promise;
  };

  const handleSelectProfileGradient = (gradientId: string | null) => {
    latestSelectedGradientRef.current = gradientId;
    setInternalEditDraft((prev: any) => ({
      ...prev,
      backgroundUrl: gradientId,
    }));
    setSettingsEditDraft((prev: any) => ({
      ...prev,
      backgroundUrl: gradientId,
    }));
    if (props.setSelfProfile) {
      props.setSelfProfile((prev: any) => (prev ? { ...prev, backgroundUrl: gradientId } : prev));
    }

    if (gradientSaveTimerRef.current) {
      clearTimeout(gradientSaveTimerRef.current);
    }

    gradientSaveTimerRef.current = setTimeout(async () => {
      const targetGradient = latestSelectedGradientRef.current;
      try {
        const res = await apiRequest<{
          id?: string;
          link?: string;
          displayName?: string;
          backgroundUrl?: string | null;
          description?: string | null;
          musicUrl?: string | null;
          musicTitle?: string | null;
          musicAuthor?: string | null;
          musicCoverUrl?: string | null;
        }>("/api/settings/profile", {
          method: "PATCH",
          body: JSON.stringify({
            backgroundUrl: targetGradient,
          }),
        });
        if (res && latestSelectedGradientRef.current === targetGradient) {
          if (props.setSelfProfile) {
            props.setSelfProfile((prev: any) => (prev ? { ...prev, ...res, backgroundUrl: targetGradient } : prev));
          }
          setInternalEditDraft((prev: any) => ({ ...prev, ...res, backgroundUrl: targetGradient }));
        }
      } catch (err) {
        console.error("Failed to update profile gradient:", err);
      }
    }, 350);
  };

  const handleBackgroundFileChange = async ({ file, crop }: ArtworkSelection) => {

    const isVideo = file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(file.name);

    // Limit file size: up to 20MB for video, 15MB for image
    const MAX_VIDEO_BYTES = 20 * 1024 * 1024;
    const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
    const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;

    if (file.size > maxBytes) {
      showAppToast({
        title: isVideo
          ? t("Размер видео не должен превышать 20 МБ")
          : t("Размер изображения не должен превышать 15 МБ"),
        type: "error",
      });
      return;
    }

    // Check video duration: must be short (<= 30 seconds)
    if (isVideo) {
      try {
        const duration = await new Promise<number>((resolve) => {
          const v = document.createElement("video");
          v.preload = "metadata";
          v.onloadedmetadata = () => {
            URL.revokeObjectURL(v.src);
            resolve(v.duration);
          };
          v.onerror = () => {
            URL.revokeObjectURL(v.src);
            resolve(0);
          };
          v.src = URL.createObjectURL(file);
        });

        if (duration > 30) {
          showAppToast({
            title: t("Видео должно быть коротким (до 30 сек)"),
            type: "error",
          });
          return;
        }
      } catch {}
    }

    setSettingsBackgroundUploading(true);
    try {
      const kind = isVideo ? "video" : "image";
      let uploadedUrl = "";
      if (props.uploadMediaFile) {
        const res = await props.uploadMediaFile(file, kind);
        uploadedUrl = res?.url ?? "";
      } else {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("kind", kind);
        const res = await apiRequest<{ id: string; url: string }>("/api/media", {
          method: "POST",
          body: formData,
        });
        uploadedUrl = res?.url ?? "";
      }

      if (uploadedUrl) {
        uploadedUrl = withArtworkCrop(uploadedUrl, crop);
        await apiRequest("/api/settings/profile", {
          method: "PATCH",
          body: JSON.stringify({ backgroundUrl: uploadedUrl }),
        });
        latestSelectedGradientRef.current = uploadedUrl;
        setInternalEditDraft((prev: any) => ({ ...prev, backgroundUrl: uploadedUrl }));
        setSettingsEditDraft((prev: any) => ({ ...prev, backgroundUrl: uploadedUrl }));
        if (props.setSelfProfile) {
          props.setSelfProfile((prev: any) => (prev ? { ...prev, backgroundUrl: uploadedUrl } : prev));
        }

        broadcastSelfProfileUpdated({
          ...(selfProfile || {}),
          id: selfProfile?.id,
          link: selfProfile?.link || "",
          displayName: selfProfile?.displayName || "",
          backgroundUrl: uploadedUrl,
        });

        showAppToast({
          title: isVideo ? t("Видео-фон профиля установлен") : t("Фон профиля установлен"),
          type: "success",
        });
      }
    } catch (err: any) {
      console.error("Failed to upload custom profile background:", err);
      showAppToast({
        title: t("Не удалось загрузить фон профиля"),
        type: "error",
      });
    } finally {
      setSettingsBackgroundUploading(false);
    }
  };

  const liveBg = props.liveBackgroundSettings ?? {
    neatPreset: "none",
    opacity: 0.28,
    motionSpeed: 0.3,
    messageThemeEnabled: true,
    transparentVisual: true,
  };
  function goBack() {
    if (showLogoutConfirmModal) return setShowLogoutConfirmModal(false);
    if (confirmEndAllSessions) return setConfirmEndAllSessions(false);
    if (sessionDetailOpen) return setSessionDetailOpen(false);
    if (collectibleModalUsername) return setCollectibleModalUsername(null);
    if (showAvatarViewer) return setShowAvatarViewer(false);
    if (settingsMoreOpen) return setSettingsMoreOpen(false);
    if (settingsPanelView === "main") return onClose();
    if (settingsPanelView === "custom-theme") return setSettingsPanelView("chats");
    if (props.fromProfile || (settingsPanelView === "moons" && props.moonsFromProfile)) return onClose();
    if (settingsPanelView === "privacy" && settingsPrivacyDetail === "lastSeenExceptions") {
      setSettingsPrivacyDetail(exceptionKind === "presence" ? "lastSeenVisibility" : "callPolicy");
    } else if (settingsPanelView === "privacy" && settingsPrivacyDetail) {
      setSettingsPrivacyDetail(null);
    } else if (settingsPanelView === "security" && settingsSecurityPanel) {
      setSettingsSecurityPanel(null);
    } else if (settingsPanelView === "security-totp-disable") {
      setSettingsPanelView("security-totp");
      setDisablePasswordInput("");
      setDisablePasswordError(null);
      setShowDisablePasswordText(false);
    } else if (settingsPanelView === "security-totp" || settingsPanelView === "security-password" || settingsPanelView === "security-email" || settingsPanelView === "security") {
      setSettingsPanelView("privacy");
    } else if (settingsPanelView === "scan-qr") {
      setSettingsPanelView("sessions");
    } else {
      setSettingsPanelView("main");
      setSettingsPrivacyDetail(null);
      setSettingsSecurityPanel(null);
      setSettingsMoreOpen(false);
    }
  }
  const overlays = [showLogoutConfirmModal, confirmEndAllSessions, sessionDetailOpen,
    collectibleModalUsername, showAvatarViewer, settingsMoreOpen].filter(Boolean).length;
  const sectionDepth = fromProfile || moonsFromProfile ? 0
    : settingsPanelView === "security" ? 2 + Number(Boolean(settingsSecurityPanel)) : settingsDepth;
  useSettingsHistory("drawer", isOpen ? 1 + sectionDepth + overlays : 0, goBack);
  usePanelEscape(isOpen && settingsPanelView !== "folders", goBack);

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <PanelPresenceScrim
          key="settings-drawer-backdrop"
          type="button"
          className={cn("fixed inset-0 z-[135]", !fromProfile && "md:bg-black/12")}
          onClick={onClose}
          tabIndex={fromProfile ? -1 : undefined}
          aria-hidden={fromProfile || undefined}
          aria-label={t("Закрыть настройки")}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : .15, ease: "easeOut" }}
        />
      )}
      <AnimatePresence onExitComplete={props.onProfileMoonsExit}>
      {isOpen && (
        <PanelPresenceFrame
          key={fromProfile ? "own-profile-editor" : "settings-drawer-content"}
          data-app-panel
          data-settings-drawer
          data-settings-view={settingsPanelView}
          id="eclipse-settings-panel"
          data-own-profile-editor={fromProfile || undefined}
          className={cn("fixed inset-y-0 left-0 z-[145] flex w-full flex-col overflow-hidden bg-[#1b1b1b] text-zinc-50 md:w-[350px] lg:w-[370px]",
            fromProfile
              ? `md:inset-y-2.5 md:left-2.5 md:rounded-[26px] shadow-2xl shadow-black/50 ${ownProfileEditorStyles.drawer}`
              : "shadow-[18px_0_42px_rgba(0,0,0,0.28)] md:inset-y-2 md:left-2 md:rounded-2xl")}
          {...(fromProfile
            ? editorMotion.frame
            : moonsFromProfile ? panelOverlayMotion(reducedMotion, "left")
              : accountPanelMotion(reducedMotion, isDesktop))}
          onAnimationComplete={(target) => {
            // Exit retains the last open render; never hide the sidebar when exit finishes.
            if (isOpen && typeof target === "object" && "transform" in target && target.transform === "none") props.onTransitionComplete?.();
          }}
          style={fromProfile ? {
            ...uiAccentStyle,
            "--app-panel-background": "var(--material-panel-solid,#1c1c1e)",
            "--app-panel-sheen": "none",
            "--app-panel-filter": "none",
            backgroundColor: "var(--material-panel-solid,#1c1c1e)",
          } as CSSProperties : { ...uiAccentStyle, ...props.panelThemeStyle }}
        >
        <motion.div variants={fromProfile ? editorMotion.content : undefined} className={fromProfile ? "flex min-h-0 flex-1 flex-col" : "contents"}>
        <PanelNavigation direction={settingsNavDirection} className="h-full min-h-0">
          <motion.div
            key={`${settingsPanelView}-${settingsPrivacyDetail ?? settingsSecurityPanel ?? "root"}`}
            custom={settingsNavDirection}
            variants={fromProfile || moonsFromProfile ? undefined : settingsPanelView === "security-email" ? emailPanelVariants : settingsSubViewVariants}
            initial={fromProfile || moonsFromProfile ? false : "initial"}
            animate={fromProfile || moonsFromProfile ? undefined : "animate"}
            exit={fromProfile || moonsFromProfile ? undefined : "exit"}
            className="flex h-full min-h-0 flex-col"
          >
            {/* Header (when not main and not qr) */}
            {settingsPanelView !== "main" && settingsPanelView !== "folders" && settingsPanelView !== "qr" && settingsPanelView !== "scan-qr" && settingsPanelView !== "custom-theme" ? (
              <div className="flex h-14 shrink-0 items-center gap-3 px-4">
                <button
                  ref={fromProfile ? profileEditorBack : undefined}
                  type="button"
                  onClick={goBack}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-zinc-300 transition-colors hover:bg-white/8 hover:text-white"
                  aria-label={t("Назад")}
                >
                  <ArrowLeft size={23} />
                </button>
                <h2 className="min-w-0 flex-1 truncate text-[20px] font-semibold leading-none">
                  {t(settingsPanelTitle ?? "")}
                </h2>
                {settingsPanelView === "edit" ? (
                  <button
                    type="button"
                    onClick={() => void saveSettingsProfile()}
                    disabled={settingsEditInvalid || settingsProfileSaving || settingsMusicUploading || settingsCoverUploading}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-zinc-300 hover:text-white hover:bg-white/8 transition-colors disabled:opacity-50 cursor-pointer"
                    aria-label={t("Сохранить профиль")}
                  >
                    {settingsProfileSaving ? <Spinner className="h-5 w-5 text-zinc-300 animate-spin" /> : <Check size={22} />}
                  </button>
                ) : null}
              </div>
            ) : null}

            {/* Main Content */}
            <div className={cn("min-h-0 flex-1 overflow-y-auto no-scrollbar", settingsPanelView === "edit" ? "pb-24" : "", (settingsPanelView === "qr" || settingsPanelView === "scan-qr" || settingsPanelView === "custom-theme" || settingsPanelView === "folders") ? "h-full w-full flex flex-col overflow-hidden" : "")}>
              {settingsPanelView === "main" ? (
                <div className="pb-6">
                  {/* Top Unified Gradient Profile Header Block matching desktop & mobile references */}
                  {(() => {
                    const effectiveGradient = getEffectiveProfileGradient(
                      selfProfile?.backgroundUrl,
                      selfProfile?.displayName,
                      selfProfile?.link
                    );
                    const effectiveAccent = getEffectiveProfileAccentColor(
                      selfProfile?.backgroundUrl,
                      selfProfile?.displayName,
                      selfProfile?.link
                    );

                    const hasBanner = Boolean(effectiveGradient || isMediaBackgroundUrl(selfProfile?.backgroundUrl));
                    return (
                      <div
                        data-on-color={hasBanner || undefined}
                        className="profile-banner-transition relative flex shrink-0 flex-col justify-between overflow-hidden transition-colors duration-150"

                      >
                        <ProfileBannerBackdrop gradient={effectiveGradient} src={isMediaBackgroundUrl(selfProfile?.backgroundUrl) ? selfProfile?.backgroundUrl : null} alt={t("Фон профиля")} hasMusic={Boolean(selfProfile?.musicUrl?.trim())} />
                        {/* Top Navbar Row */}
                        <div className="relative z-30 flex h-14 shrink-0 items-center justify-between px-4">
                          <button
                            type="button"
                            onClick={goBack}
                            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-white/90 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                            aria-label={t("Закрыть")}
                          >
                            <ArrowLeft size={23} />
                          </button>
                          <h2 className="min-w-0 flex-1 text-left px-1.5 truncate text-[20px] font-bold text-white drop-shadow-sm leading-none">
                            {t("Настройки")}</h2>
                          <div className="flex items-center gap-1">
                            {(!selfProfile?.link || selfProfile.usernameHidden) && (
                              <button
                                type="button"
                                onClick={() => setSettingsPanelView("qr")}
                                className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-white/90 cursor-pointer"
                                aria-label={t("QR-код профиля")}
                                onPointerEnter={preloadProfileQrPanel} onFocus={preloadProfileQrPanel}
                              >
                                <QrCode size={21} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={handleOpenEditProfile}
                              className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-white/90 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                              aria-label={t("Редактировать профиль")}
                            >
                              <MdEdit size={22} />
                            </button>
                            <div className="relative z-50">
                              <button
                                type="button"
                                onClick={() => setSettingsMoreOpen((v) => !v)}
                                className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-white/90 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                                aria-label={t("Еще")}
                              >
                                <MoreVertical size={22} />
                              </button>
                              <AnimatePresence>
                                {settingsMoreOpen ? (
                                  <motion.div
                                    data-liquid-glass className="absolute right-0 top-11 z-[100] w-36 overflow-hidden rounded-[18px] bg-[#1e1e1e]/95 p-1 shadow-[0_18px_38px_rgba(0,0,0,0.55)] ring-1 ring-white/[0.08]"
                                    {...anchoredMenuMotion(reducedMotion, "right")}
                                    style={{ transformOrigin: "top right" }}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSettingsMoreOpen(false);
                                        setShowLogoutConfirmModal(true);
                                      }}
                                      className="flex h-9 w-full items-center gap-2.5 rounded-[13px] px-3 text-left text-[13.5px] font-semibold text-zinc-100 transition-colors hover:bg-white/[0.08] active:scale-[0.98] cursor-pointer"
                                    >
                                      <LogOut size={16} className="text-white" />
                                      <span>{t("Выйти")}</span>
                                    </button>
                                  </motion.div>
                                ) : null}
                              </AnimatePresence>
                            </div>
                          </div>
                        </div>

                        {/* Avatar, Display Name, Status */}
                        <div className={cn("relative z-10 flex flex-col items-center px-4 pt-3 text-center", hasBanner && !selfProfile?.musicUrl ? "pb-9" : "pb-3")}>
                          <div className="relative w-[124px] h-[124px] sm:w-[118px] sm:h-[118px] flex items-center justify-center">
                            {/* Subtle elegant white radial halo behind avatar like in Telegram */}
                            {effectiveGradient ? (
                              <div
                                className="pointer-events-none absolute -inset-6 rounded-full opacity-35 blur-xl select-none"
                                style={{
                                  background: "radial-gradient(circle, rgba(255,255,255,0.5) 0%, rgba(255,255,255,0.12) 45%, transparent 70%)",
                                }}
                              />
                            ) : null}
                            <AnimatePresence mode="wait">
                              {selfStoryGroup && selfStoryGroup.stories.length > 0 ? (
                                <motion.button
                                  key="settings-story-avatar"
                                  type="button"
                                  onClick={(event) => {
                                    if (onOpenStory) {
                                      onOpenStory(event.currentTarget);
                                    } else if (isRealMediaAvatar(selfProfile?.avatarUrl)) {
                                      setShowAvatarViewer(true);
                                    }
                                  }}
                                  className="group relative flex items-center justify-center shrink-0 cursor-pointer rounded-full transition-transform active:scale-[0.98]"
                                  title={t("Просмотреть историю")}
                                  aria-label={t("Просмотреть свою историю")}
                                  initial={{ opacity: 0, scale: 0.95 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={{ opacity: 1, scale: 1, transition: { duration: 0 } }}
                                  transition={{ duration: .18, ease: "easeOut" }}
                                >
                                  <StoryAvatarRing
                                    seen={!selfStoryGroup.hasUnviewed}
                                    stories={selfStoryGroup.stories}
                                    animateOnMount={animateStoryRing}
                                    className="w-[124px] h-[124px] p-[8px] sm:w-[118px] sm:h-[118px] sm:p-[7px]"
                                    innerClassName="overflow-visible"
                                  >
                                    <MediaAvatar
                                      src={selfProfile?.avatarUrl ?? undefined}
                                      alt={selfProfile?.displayName ?? "U"}
                                      className="h-full w-full bg-zinc-700 text-white shadow-[0_14px_36px_rgba(0,0,0,0.32)] border-0 ring-0 outline-none"
                                      fallbackText={(selfProfile?.displayName ?? "U").slice(0, 1)}
                                      autoPlay
                                    />
                                  </StoryAvatarRing>
                                </motion.button>
                              ) : (
                                <motion.button
                                  key="settings-plain-avatar"
                                  type="button"
                                  onClick={() => {
                                    if (isRealMediaAvatar(selfProfile?.avatarUrl)) {
                                      setShowAvatarViewer(true);
                                    }
                                  }}
                                  className={cn(
                                    "group relative w-[108px] h-[108px] sm:w-[104px] sm:h-[104px] flex items-center justify-center shrink-0 rounded-full",
                                    isRealMediaAvatar(selfProfile?.avatarUrl)
                                      ? "cursor-pointer transition-transform hover:scale-[1.02] active:scale-[0.98]"
                                      : "cursor-default"
                                  )}
                                  title={isRealMediaAvatar(selfProfile?.avatarUrl) ? t("Нажмите, чтобы просмотреть фотографию") : undefined}
                                  initial={false}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={{ opacity: 0, scale: 0.95 }}
                                  transition={{ duration: .18, ease: "easeOut" }}
                                >
                                  <MediaAvatar
                                    src={selfProfile?.avatarUrl ?? undefined}
                                    alt={selfProfile?.displayName ?? "U"}
                                    className="h-[108px] w-[108px] sm:h-[104px] sm:w-[104px] bg-zinc-700 text-white shadow-[0_14px_36px_rgba(0,0,0,0.32)] border-0 ring-0 outline-none"
                                    fallbackText={(selfProfile?.displayName ?? "U").slice(0, 1)}
                                    autoPlay
                                  />
                                </motion.button>
                              )}
                            </AnimatePresence>
                          </div>
                          <p data-profile-banner-identity className="mt-2 max-w-full truncate text-[20px] font-semibold leading-tight text-white tracking-tight">
                            <VerifiedTitle showDetails kind="user" link={selfProfile?.link ?? ""}>{selfProfile?.displayName ?? t("Профиль")}</VerifiedTitle>
                          </p>
                          <span
                            data-profile-banner-identity
                            className="relative mt-0.5 inline-flex items-center rounded-full px-2.5 py-0 text-[13px] font-medium text-white/80 select-none cursor-default"
                          >
                            <span>{t("в сети")}</span>
                          </span>
                        </div>

            {/* Music stays on the profile banner. */}
                        <ProfileMoonBalance profileId={selfProfile?.id} walletOwnerId={walletOwner}
                          onOpen={() => setSettingsPanelView("moons")} className="mt-1 pb-2">
                          {selfProfile?.musicUrl ? (
                            <div data-profile-music-slot className="w-full relative z-10 mt-1 pb-2">
                              <ProfileMusicCaption
                                url={selfProfile.musicUrl}
                                title={selfProfile.musicTitle}
                                author={selfProfile.musicAuthor}
                                coverUrl={selfProfile.musicCoverUrl}
                              />
                            </div>
                          ) : null}
                        </ProfileMoonBalance>
                      </div>
                    );
                  })()}

                  <div className="relative mx-4 mt-2 grid gap-2.5 sm:mx-5" data-settings-profile-panels>
                    {((selfProfile?.link && !selfProfile.usernameHidden) || selfProfile?.description?.trim()) && (
                      <div className="profile-info-card settings-overview bg-white/[0.04]">
                        {selfProfile?.link && !selfProfile.usernameHidden && (
                          <ProfileUsernameField
                            link={selfProfile.link}
                            secondaryLinks={selfProfile.secondaryLinks}
                            onSelectSecondary={setCollectibleModalUsername}
                            onOpenQr={() => setSettingsPanelView("qr")}
                            preloadQr={preloadProfileQrPanel}
                          />
                        )}
                        <ProfileDescriptionField description={selfProfile?.description} about />
                      </div>
                    )}

                    {[{ id: "general", items: settingsMainItems }, { id: "moons", items: moonItems }].map(({ id, items }) => (
                      <div key={id} data-settings-section={id} className="space-y-0.5 overflow-hidden rounded-[20px] bg-white/[0.04] p-1 shadow-[0_10px_28px_rgba(0,0,0,0.12)]">
                        {items.map((item) => {
                          const Icon = item.icon;
                          return (
                            <button
                              key={item.view}
                              type="button"
                              onClick={() => setSettingsPanelView(item.view)}
                              className="mx-0.5 flex min-h-[44px] w-[calc(100%-4px)] cursor-pointer items-center gap-3.5 rounded-[14px] px-3.5 py-2 text-start text-[15px] font-medium text-zinc-100 transition-colors hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ui-accent-text,currentColor)] active:scale-[0.99]"
                            >
                              <span className="grid size-8 shrink-0 place-items-center text-zinc-400" aria-hidden="true">
                                <Icon size={19} />
                              </span>
                              <span className="min-w-0 flex-1 leading-5">
                                {item.label}
                              </span>
                              {item.view === "sessions" ? (
                                (settingsSessions.length > 0 || settingsCurrentSessionId || Array.isArray(props.settingsSessions)) &&
                                <span className="shrink-0 text-[13px] text-zinc-400 tabular-nums">{settingsSessions.length}</span>
                              ) : item.view === "language" ? (
                                <span className="shrink-0 text-[13px] text-zinc-400">{locale === "ru" ? "Русский" : "English"}</span>
                              ) : item.view === "moons" ? (
                                <span data-moon-balance className="shrink-0 text-[13px] text-zinc-400 tabular-nums">{formattedMoons}</span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              ) : settingsPanelView === "folders" ? (
                <SettingsFolders key={selfProfile?.id} desktop={isDesktop} back={() => setSettingsPanelView("main")} />
              ) : settingsPanelView === "moons" ? (
                <SettingsMoons key={selfProfile?.id} {...moonBalance} focusFromProfile={props.moonsFromProfile} />
              ) : settingsPanelView === "edit" ? (
                <div className="pb-5 space-y-4">
                  {/* Personal media and status stay together in the profile editor. */}
                  {(() => {
                    const currentBg = settingsEditDraft?.backgroundUrl !== undefined ? settingsEditDraft.backgroundUrl : (selfProfile?.backgroundUrl ?? null);
                    const isCustomMediaBg = isMediaBackgroundUrl(currentBg);
                    const previewGradient = getEffectiveProfileGradient(currentBg, selfProfile?.displayName, selfProfile?.link);
                    return (
                      <section className="mx-3 overflow-hidden rounded-[24px] bg-white/[0.04]" data-profile-background-editor>
                        <ProfileEditorBanner src={isCustomMediaBg ? currentBg : null} gradient={previewGradient} busy={settingsBackgroundUploading} alt={t("Фон профиля")}>
                          <div className="absolute end-3 top-3 z-10 flex gap-1.5">
                            <button type="button" data-liquid-glass onClick={() => backgroundInputRef.current?.click()} disabled={settingsBackgroundUploading}
                              title={t("Загрузить фото или видео фон")} aria-label={t("Загрузить фон")}
                              className="grid size-10 cursor-pointer place-items-center rounded-full bg-zinc-900/80 text-white disabled:opacity-50">
                              <ImagePlus size={20} />
                            </button>
                            {currentBg && currentBg !== "none" ? <button type="button" data-liquid-glass onClick={() => handleSelectProfileGradient("none")} disabled={settingsBackgroundUploading}
                              title={t("Без фона")} aria-label={t("Без фона")}
                              className="grid size-10 cursor-pointer place-items-center rounded-full bg-zinc-900/80 text-white disabled:opacity-50">
                              <Ban size={19} />
                            </button> : null}
                          </div>
                          <ArtworkFileInput inputRef={backgroundInputRef} kind="banner" accept="image/*,video/*,.mp4,.webm,.mov,.m4v,.heic,.heif" onSelect={handleBackgroundFileChange} />
                        <div className="relative flex flex-col items-center">
                          <button type="button" disabled={settingsAvatarUploading} onClick={() => settingsAvatarInputRef.current?.click()}
                            title={t("Выбрать новую фотографию")} aria-label={t("Выбрать новую фотографию")}
                            className="group relative size-24 cursor-pointer rounded-full ring-[3px] ring-[var(--ui-card,#252527)] disabled:opacity-85 md:size-28">
                            <MediaUploadTransition src={settingsEditDraft?.avatarUrl ?? selfProfile?.avatarUrl} busy={settingsAvatarUploading} className="size-24 overflow-visible rounded-full md:size-28">
                              <MediaAvatar
                                className="size-24 rounded-full border-0 ring-0 md:size-28"
                                src={settingsEditDraft?.avatarUrl ?? selfProfile?.avatarUrl ?? undefined}
                                alt={selfProfile?.displayName ?? "User"}
                                fallbackText={(selfProfile?.displayName ?? "U").slice(0, 1)}
                              />
                            </MediaUploadTransition>
                            <span data-on-color className="absolute bottom-0 right-0 z-[1] grid size-7 place-items-center rounded-full bg-[var(--ui-accent-solid,#8052d9)] text-white ring-2 ring-[var(--ui-card,#252527)]"><Camera size={15} /></span>
                          </button>
                          <ArtworkFileInput inputRef={settingsAvatarInputRef} accept="image/*,video/*,.mp4,.webm,.mov,.m4v,.heic,.heif" onSelect={uploadSettingsAvatar} />
                          <div data-profile-banner-identity className="mt-3 flex max-w-full items-center justify-center gap-1.5" style={{ color: "var(--profile-banner-ink)" }}>
                            <p className="min-w-0 truncate text-[18px] font-semibold leading-7 md:text-[20px]"><VerifiedTitle showEmojiStatus={false} kind="user" link={selfProfile?.link ?? ""}>{settingsEditDraft?.displayName || selfProfile?.displayName || t("Профиль")}</VerifiedTitle></p>
                            <EmojiStatusControl inheritColor value={selfProfile?.emojiStatusId ?? null} glass={liveBg.transparentVisual}
                                onChange={async emojiStatusId => {
                                  const saved = await apiRequest<{ emojiStatusId: string | null }>("/api/settings/profile", {
                                    method: "PATCH", body: JSON.stringify({ emojiStatusId }),
                                  });
                                  props.setSelfProfile?.((prev: SelfProfile | null) => prev ? { ...prev, emojiStatusId: saved.emojiStatusId } : prev);
                                  props.setSettingsProfileDetails?.((prev: SettingsProfileDetails | null) => prev ? { ...prev, emojiStatusId: saved.emojiStatusId } : prev);
                                  if (selfProfile) broadcastSelfProfileUpdated({ ...selfProfile, emojiStatusId: saved.emojiStatusId });
                                }} />
                          </div>
                          <span data-profile-banner-identity className="mt-1 text-[13px] leading-5 opacity-80" style={{ color: "var(--profile-banner-ink)" }}>{t("в сети")}</span>
                        </div>
                        </ProfileEditorBanner>
                        {!isCustomMediaBg ? <details className="profile-banner-colors group/colors" data-profile-gradient-picker>
                          <summary className="flex min-h-10 cursor-pointer list-none items-center justify-center gap-1.5 px-4 text-[13px] font-medium text-zinc-300 transition-colors hover:text-zinc-100">{t("Цвет баннера")}<ChevronDown size={14} className="transition-transform duration-200 group-open/colors:rotate-180" /></summary>
                          <div className="grid grid-cols-8 justify-items-center gap-y-2 px-3 pt-1 pb-3">
                            {PROFILE_GRADIENT_PRESETS.map(preset => <button key={preset.id} type="button" disabled={settingsBackgroundUploading} aria-pressed={currentBg === preset.id} onClick={() => handleSelectProfileGradient(preset.id)} title={t(preset.name ?? "")} aria-label={t(preset.name ?? "")}
                              className={cn("grid size-6 cursor-pointer place-items-center rounded-full transition-transform hover:scale-110 disabled:opacity-50", currentBg === preset.id && "ring-2 ring-[var(--ui-accent-solid)] ring-offset-2 ring-offset-[var(--ui-card,#252527)]")}
                              style={{ background: preset.gradient }}>{currentBg === preset.id ? <Check size={12} className="text-white drop-shadow-sm" /> : null}</button>)}
                          </div>
                        </details> : null}
                      </section>
                    );
                  })()}

                  {/* Profile Edit Inputs */}
                  <div className="space-y-3.5">
                    {/* Name and Bio Card */}
                    <div className="mx-5 overflow-hidden rounded-[24px] bg-white/[0.04] p-4 space-y-3 shadow-[0_10px_28px_rgba(0,0,0,0.12)]">
                      <div className="rounded-[18px] border border-white/[0.08] bg-transparent focus-within:border-[var(--ui-accent-solid,#38bdf8)] transition-all px-4 py-3.5">
                        <input
                          type="text"
                          value={settingsEditDraft?.displayName ?? ""}
                          onChange={(e) => setSettingsEditDraft((prev: any) => ({ ...prev, displayName: e.target.value }))}
                          className="w-full bg-transparent text-[15px] font-normal text-white outline-none placeholder:text-zinc-500"
                          placeholder={t("Имя")}
                          maxLength={64}
                        />
                      </div>

                      <div className="rounded-[18px] border border-white/[0.08] bg-transparent focus-within:border-[var(--ui-accent-solid,#38bdf8)] transition-all px-4 py-3">
                        <textarea
                          value={settingsEditDraft?.description ?? ""}
                          onChange={(e) => setSettingsEditDraft((prev: any) => ({ ...prev, description: e.target.value }))}
                          className="min-h-[46px] w-full bg-transparent text-[15px] font-normal text-white outline-none placeholder:text-zinc-500 resize-none leading-relaxed"
                          placeholder={t("О себе (необязательно)")}
                          maxLength={256}
                        />
                      </div>
                    </div>
                    <p className="px-7 text-[12.5px] text-zinc-500 leading-snug">


                      {t("Расскажите немного о себе, своих увлечениях или проектах.")}<br />{t("Пример: 20 лет, музыкант, пишу треки и создаю визуальный арт")}</p>

                    {/* Unique Name (Username) Card with Hide Function */}
                    <div className="mx-5 overflow-hidden rounded-[24px] bg-white/[0.04] p-4 shadow-[0_10px_28px_rgba(0,0,0,0.12)] space-y-2.5">
                      <div className="px-1 text-[14px] font-medium text-zinc-300">{t("Уникальное имя")}</div>
                      <div className="rounded-[18px] border border-white/[0.08] bg-transparent focus-within:border-[var(--ui-accent-solid,#38bdf8)] transition-all px-4 py-3.5">
                        <input
                          type="text"
                          value={settingsEditDraft?.link ?? ""}
                          onChange={(e) => setSettingsEditDraft((prev: any) => ({ ...prev, link: e.target.value }))}
                          className="w-full bg-transparent text-[15px] font-normal text-white outline-none placeholder:text-zinc-500"
                          placeholder="username"
                          maxLength={32}
                        />
                      </div>
                      {linkInvalid ? (
                        <p className="px-2 pt-1 text-[12px] font-medium text-red-400">


                          {t("Уникальное имя должно содержать 4–32 символа (латиница a–z, 0–9, _)")}</p>
                      ) : null}
                      <button type="button" role="switch" aria-checked={Boolean(settingsEditDraft?.usernameHidden)} aria-label={t("Скрыть уникальное имя")}
                        onClick={() => setSettingsEditDraft((prev: SettingsEditDraft) => ({ ...prev, usernameHidden: !prev.usernameHidden }))}
                        className="flex w-full cursor-pointer items-center gap-3 rounded-[14px] px-1 pt-2 text-left">
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px] font-medium leading-5 text-zinc-100">{t("Скрыть уникальное имя")}</span>
                          <span className="mt-0.5 block text-[12px] leading-4 text-zinc-400">{t("Не показывать другим пользователям")}</span>
                        </span>
                        <LiquidSwitchIndicator checked={Boolean(settingsEditDraft?.usernameHidden)} />
                      </button>
                    </div>

                    {/* Explanatory notes matching Telegram/Eclipse style */}
                    <div className="space-y-2.5 px-7 text-[12.5px] text-zinc-500 leading-relaxed">
                      <p>



                        {t("Вы можете выбрать уникальное имя в ")}<strong className="font-semibold text-zinc-300">Eclipse</strong>{t(". В этом случае другие пользователи смогут найти вас по этому имени и связаться с вами.")}</p>
                      <p>


                        {t("Если уникальное имя скрыто, оно не будет отображаться в вашем публичном профиле для других пользователей.")}</p>
                      <p>



                        {t("Можно использовать символы ")}<strong className="font-semibold text-zinc-300">a–z</strong>, <strong className="font-semibold text-zinc-300">0–9</strong> {t(" и знак подчеркивания. Минимальная длина — ")}<strong className="font-semibold text-zinc-300">4</strong> {t(" символа.")}</p>
                    </div>

                    <ProfileMusicEditor music={settingsEditDraft} uploading={settingsMusicUploading} coverUploading={settingsCoverUploading}
                      saving={settingsProfileSaving}
                      onRemove={() => {
                        pendingUploadsRef.current.music = undefined;
                        pendingUploadsRef.current.musicCover = undefined;
                        setSettingsEditDraft((prev: SettingsEditDraft) => ({ ...prev, musicUrl: null, musicTitle: "", musicAuthor: "", musicCoverUrl: null }));
                      }}
                      onChooseAudio={() => musicInputRef.current?.click()} onChooseCover={() => musicCoverInputRef.current?.click()}
                      onTitleChange={musicTitle => setSettingsEditDraft((prev: SettingsEditDraft) => ({ ...prev, musicTitle }))}
                      onAuthorChange={musicAuthor => setSettingsEditDraft((prev: SettingsEditDraft) => ({ ...prev, musicAuthor }))}
                    />
                      <input
                        ref={musicInputRef}
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={uploadSettingsMusic}
                      />
                      <input
                        ref={musicCoverInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={uploadSettingsMusicCover}
                      />

                  </div>
                </div>
              ) : settingsPanelView === "privacy" || settingsPanelView === "security" ? (
                settingsPrivacyDetail ? (
                  /* Detail Sub-Screen for selected Privacy item */
                  settingsPrivacyDetail === "lastSeenExceptions" ? (
                    <div className="px-4 pt-1.5 pb-[max(16px,env(safe-area-inset-bottom))]">
                      {/* Search Bar */}
                      <div className="relative mb-2.5">
                        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
                        <input
                          ref={exceptionSearchInput}
                          type="search"
                          name="eclipse-exception-search"
                          autoComplete="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          data-lpignore="true"
                          data-form-type="other"
                          value={exceptionSearchQuery}
                          onChange={(e) => setExceptionSearchQuery(e.target.value)}
                          aria-label={t("Поиск по имени или @username")}
                          placeholder={t("Поиск по имени или @username")}
                          className="w-full h-10 pl-9 pr-10 rounded-[14px] bg-white/[0.06] border-0 text-[16px] text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/20 transition-colors md:text-[14px] [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
                        />
                        {exceptionSearchQuery ? (
                          <button
                            type="button"
                            onClick={() => { setExceptionSearchQuery(""); exceptionSearchInput.current?.focus(); }}
                            aria-label={t("Очистить поиск")}
                            className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-[14px] text-zinc-400 hover:text-white cursor-pointer"
                          >
                            <X size={15} />
                          </button>
                        ) : null}
                      </div>

                      {/* Current Exceptions list */}
                      <AnimatePresence initial={false}>
                        {selectedExceptions.length > 0 && (
                          <motion.div key="exceptions" {...exceptionListMotion} className="overflow-hidden">
                            <div className="pb-3">
                              <PrivacySection title={t("В исключениях ({0})", { 0: selectedExceptions.length })}>
                                <AnimatePresence initial={false}>
                                  {selectedExceptions.map(excUser => (
                                    <motion.div key={excUser.id} {...exceptionListMotion} className="overflow-hidden">
                                      <PrivacyExceptionRow
                                        user={excUser}
                                        added
                                        disabled={privacySaving}
                                        onClick={() => void removeExceptionDirectly(excUser.id)}
                                      />
                                    </motion.div>
                                  ))}
                                </AnimatePresence>
                              </PrivacySection>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      <PrivacySection title={exceptionSearchQuery.trim() ? t("Результаты поиска") : t("Контакты и личные чаты")}>
                        {exceptionCandidatesLoading ? (
                          <div role="status" className="flex items-center justify-center py-6">
                            <span className="sr-only">{t("Загрузка…")}</span>
                            <Spinner className="h-5 w-5 text-zinc-400 animate-spin" />
                          </div>
                        ) : loadedExceptionDirectory?.failed ? (
                          <div className="flex flex-col items-center gap-1 px-2 py-4 text-center text-[13px] text-zinc-400">
                            <p role="status">{t("Не удалось загрузить контакты и личные чаты")}</p>
                            <button type="button" className="min-h-10 rounded-lg px-3 font-medium text-[color:var(--ui-accent-text,currentColor)] hover:bg-white/8" onClick={() => setExceptionDirectoryRequest(request => request + 1)}>
                              {t("Попробовать снова")}
                            </button>
                          </div>
                        ) : exceptionResults.length ? (
                          <div className="space-y-0.5">
                            {exceptionResults.map(candidate => <PrivacyExceptionRow key={candidate.id} user={candidate}
                              added={false} disabled={privacySaving} onClick={() => void addException(candidate)} />)}
                          </div>
                        ) : (
                          <p className="py-5 text-center text-[13px] text-zinc-500">
                            {exceptionSearchQuery.trim() ? t("Пользователи не найдены") : t("Нет пользователей для добавления")}
                          </p>
                        )}
                      </PrivacySection>
                    </div>
                  ) : (
                  <div className="p-4 space-y-4">
                    <PrivacySection title={SETTINGS_PRIVACY_DETAIL_TITLES[settingsPrivacyDetail] || t("Настройка")}>
                      {settingsPrivacyDetail === "lastSeenVisibility" || settingsPrivacyDetail === "onlineVisibility" || settingsPrivacyDetail === "callPolicy" ? (
                        <>
                          {[
                            { value: "all", label: t("Все") },
                            { value: "contacts", label: t(settingsPrivacyDetail === "callPolicy" ? "Только контакты" : "Мои контакты") },
                            { value: "none", label: t("Никто") },
                          ].map((opt) => {
                            const currentVal = settingsPrivacyDetail === "callPolicy" ? settingsPrivacy.callPolicy : settingsPrivacy.lastSeenVisibility;
                            const selected = currentVal === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                disabled={privacySaving}
                                onClick={() => void updatePrivacyInternal(settingsPrivacyDetail === "callPolicy" ? { callPolicy: opt.value as "all" | "contacts" | "none" } : { lastSeenVisibility: opt.value as any, onlineVisibility: opt.value as any })}
                                className={cn(
                                  "mx-0.5 w-[calc(100%-4px)] rounded-[14px] flex min-h-[48px] items-center justify-between px-3.5 py-2.5 text-left transition-all hover:bg-white/[0.08] active:scale-[0.99] cursor-pointer",
                                  selected ? "bg-white/[0.06]" : ""
                                )}
                              >
                                <span className="text-[15px] font-medium text-zinc-100">{opt.label}</span>
                                <SettingsRadioIndicator selected={selected} />
                              </button>
                            );
                          })}
                        </>
                      ) : settingsPrivacyDetail === "firstMessagePolicy" ? (
                        <>
                          {[
                            { value: "all", label: t("Все пользователи") },
                            { value: "contacts", label: t("Только контакты") },
                            { value: "none", label: t("Никто (запретить новые диалоги)") },
                          ].map((opt) => {
                            const selected = settingsPrivacy.firstMessagePolicy === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() => void updatePrivacyInternal({ firstMessagePolicy: opt.value as any })}
                                className={cn(
                                  "mx-0.5 w-[calc(100%-4px)] rounded-[14px] flex min-h-[48px] items-center justify-between px-3.5 py-2.5 text-left transition-all hover:bg-white/[0.08] active:scale-[0.99] cursor-pointer",
                                  selected ? "bg-white/[0.06]" : ""
                                )}
                              >
                                <span className="text-[15px] font-medium text-zinc-100">{opt.label}</span>
                                <SettingsRadioIndicator selected={selected} />
                              </button>
                            );
                          })}
                        </>
                      ) : null}
                    </PrivacySection>

                    {settingsPrivacyDetail === "callPolicy" && <>
                      <p className="px-3 text-[12px] leading-5 text-zinc-400">{t("Выберите, кто может звонить вам. Исключения действуют независимо от основного правила.")}</p>
                      <PrivacySection title={t("Исключения")}>
                        {settingsPrivacy.callPolicy === "none" ? (
                          <PrivacyNavigationRow
                            icon={<PrivacyExceptionIcon mark="allow" />}
                            label={t("Всегда разрешать")}
                            value={String((settingsPrivacy.callAllowUserIds || []).length)}
                            onClick={() => void openExceptionsSubView("callAllow")}
                          />
                        ) : (
                          <PrivacyNavigationRow
                            icon={<PrivacyExceptionIcon mark="deny" />}
                            label={t("Никогда не разрешать")}
                            value={String((settingsPrivacy.callDenyUserIds || []).length)}
                            onClick={() => void openExceptionsSubView("callDeny")}
                          />
                        )}
                      </PrivacySection>
                    </>}
                    {settingsPrivacyDetail === "lastSeenVisibility" || settingsPrivacyDetail === "onlineVisibility" ? (
                      <PrivacySection title={t("Исключения")}>
                        <button type="button"
                          onClick={() => void openExceptionsSubView()}
                          className="mx-1 w-[calc(100%-8px)] rounded-[14px] flex min-h-[48px] items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-white/[0.08] active:scale-[0.99] cursor-pointer"
                        >
                          {/* Left: Icon and Text */}
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <span className="grid h-9 w-9 shrink-0 place-items-center text-zinc-300">
                              <PrivacyExceptionIcon mark={settingsPrivacy.lastSeenVisibility === "all" ? "deny" : settingsPrivacy.lastSeenVisibility === "none" ? "allow" : undefined} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <span className="block text-[15px] font-medium text-zinc-100">
                                {settingsPrivacy.lastSeenVisibility === "all"
                                  ? t("Никогда не показывать")
                                  : settingsPrivacy.lastSeenVisibility === "none"
                                  ? t("Всегда показывать")
                                  : t("Исключения")}
                              </span>
                              <span className="block mt-0.5 text-[12px] text-zinc-400 leading-normal">
                                {settingsPrivacy.lastSeenVisibility === "all"
                                  ? t("Скрыть активность от выбранных")
                                  : settingsPrivacy.lastSeenVisibility === "none"
                                  ? t("Показывать только выбранным")
                                  : t("Исключения из правил")}
                              </span>
                            </div>
                          </div>

                          {/* Right: Exception count and right arrow */}
                          <div className="flex items-center gap-2 shrink-0 pl-1 text-zinc-400">
                            <span className="text-[14px] font-normal">
                              {(settingsPrivacy.presenceExceptionUserIds || []).length}
                            </span>
                            <ChevronRight size={17} className="shrink-0 text-zinc-500" />
                          </div>
                        </button>
                      </PrivacySection>
                    ) : null}

                    {settingsPrivacyDetail === "lastSeenVisibility" ? (
                      <PrivacySection title={t("Индикатор активности")}>
                        <PrivacyToggleRow
                          icon={IoEyeOff}
                          label={t("Скрыть статус ввода")}
                          description={t("Скрывает набор текста, запись и отправку медиа.")}
                          checked={!settingsPrivacy.showTyping && !settingsPrivacy.showMediaActivity}
                          onChange={(val) => void updatePrivacyInternal({ showTyping: !val, showMediaActivity: !val })}
                        />
                      </PrivacySection>
                    ) : null}
                  </div>
                )) : (
                  /* Main Privacy & Security Overview */
                  <div className="p-4 space-y-4">
                    <PrivacySection title={t("Безопасность")}>
                      <PrivacyNavigationRow
                        icon={<FaLock size={22} />}
                        label={t("Двухфакторная аутентификация (2FA)")}
                        value={settingsTotpEnabled ? t("Включено") : t("Выключено")}
                        onClick={() => {
                          setTotpError(null);
                          setSettingsPanelView("security-totp");
                          if (passwordVerified && !settingsTotpEnabled && !settingsTotpQrUrl) {
                            void startTotpSetupInternal();
                          }
                        }}
                      />
                      <PrivacyNavigationRow
                        icon={<FaKey size={22} />}
                        label={t("Сменить пароль")}
                        value={t("Изменение пароля аккаунта")}
                        onClick={() => setSettingsPanelView("security-password")}
                      />
                      <PrivacyNavigationRow
                        icon={<MdEmail size={22} />}
                        label={t("Электронная почта")}
                        value={maskSettingsEmail(selfProfile?.email) || t("Сменить почту")}
                        onClick={() => {
                          emailChanged.current = false;
                          setSettingsPanelView("security-email");
                        }}
                      />
                    </PrivacySection>

                    <PrivacySection title={t("Приватность")}>
                      <PrivacyNavigationRow
                        label={t("Кто видит мою активность")}
                        value={settingsPrivacy.lastSeenVisibility === "all" ? t("Все") : settingsPrivacy.lastSeenVisibility === "contacts" ? t("Контакты") : t("Никто")}
                        onClick={() => setSettingsPrivacyDetail("lastSeenVisibility")}
                      />
                      <PrivacyToggleRow
                        label={t("Прочтение сообщений")}
                        description={t("Скрывать отметку о прочтении сообщений")}
                        checked={!settingsPrivacy.showReadReceipts}
                        onChange={(val) => void updatePrivacyInternal({ showReadReceipts: !val })}
                      />
                      <PrivacyToggleRow
                        label={t("Поиск по username")}
                        description={t("Разрешить поиск вашей учетной записи по уникальному имени")}
                        checked={settingsPrivacy.allowUsernameSearch}
                        onChange={(val) => void updatePrivacyInternal({ allowUsernameSearch: val })}
                      />
                      <PrivacyToggleRow
                        label={t("Скрывать новые подарки")}
                        description={t("Скрывать в профиле подарки от других и покупки для себя")}
                        checked={settingsPrivacy.showNewGifts === false}
                        onChange={(hidden) => void updatePrivacyInternal({ showNewGifts: !hidden })}
                      />
                      {walletOwner && <PrivacyToggleRow
                        label="Показывать баланс другим"
                        description="Посетители вашего профиля смогут увидеть ваш баланс Лун. Ваш баланс останется виден вам независимо от этой настройки."
                        checked={moonPrivacyReady && settingsPrivacy.showMoonBalance === true}
                        disabled={!moonPrivacyReady || privacySaving}
                        onChange={(val) => void updatePrivacyInternal({ showMoonBalance: val })}
                      />}
                      <PrivacyToggleRow
                        label={t("Добавление в группы")}
                        description={t("Разрешить другим добавлять вас в группы")}
                        checked={settingsPrivacy.allowGroupAdd}
                        onChange={(val) => void updatePrivacyInternal({ allowGroupAdd: val })}
                      />
                      <PrivacyNavigationRow
                        label={t("Звонки")}
                        value={settingsPrivacy.callPolicy === "contacts" ? t("Только контакты") : settingsPrivacy.callPolicy === "none" ? t("Никто") : t("Все")}
                        onClick={() => setSettingsPrivacyDetail("callPolicy")}
                      />
                      <PrivacyNavigationRow
                        label={t("Новые сообщения")}
                        value={settingsPrivacy.firstMessagePolicy === "all" ? t("Все") : settingsPrivacy.firstMessagePolicy === "contacts" ? t("Контакты") : t("Никто")}
                        onClick={() => setSettingsPrivacyDetail("firstMessagePolicy")}
                      />
                    </PrivacySection>
                  </div>
                )
              ) : settingsPanelView === "chats" ? (
                /* Customization / Appearance Panel */
                <div className="p-4 space-y-4 pb-8">
                  <AppearanceThemeSelector />
                  <PrivacySection title={t("Цветовая тема")}>
                    {(() => {
                      const activePreset = SETTINGS_LIVE_PRESETS.find((p) => p.id === localThemePreset) || SETTINGS_LIVE_PRESETS[0];
                      const customTheme = liveBg.customThemeEnabled ? liveBg.customTheme : null;
                      const activeBackdrop = customTheme ? customThemeChatBackground(customTheme) : `var(--chat-wallpaper-${activePreset.id}, ${THEME_BACKDROP_MAP[activePreset.id] || THEME_BACKDROP_MAP.none})`;
                      const activeSvg = customTheme?.backgroundMode === "image" ? null : (THEME_SVG_MAP[activePreset.id] || "/chat-bg-official.svg");
                      const activeDoodleGradient = customTheme ? "none" : `var(--chat-pattern-ink, ${THEME_DOODLE_GRADIENT_MAP[activePreset.id] || THEME_DOODLE_GRADIENT_MAP.none})`;
                      const activeThemeColor = customTheme ? customThemeTextColor(customTheme) : "var(--ui-accent-solid, #38bdf8)";

                      return (
                        <div className="p-2 space-y-3">
                          {/* Live Interactive Chat Theme Preview Card matching Eclipse Messenger */}
                          <div
                            className="relative overflow-hidden rounded-[24px] p-3.5 sm:p-4 flex flex-col justify-center gap-2.5 shadow-md border border-white/8 min-h-[176px] select-none"
                            style={{
                              background: activeBackdrop,
                            }}
                          >
                            {/* Live Theme Doodle Vector Layer */}
                            {activeSvg && (
                              <div
                                className="absolute inset-0 pointer-events-none opacity-35"
                                style={{
                                  background: activeDoodleGradient,
                                  WebkitMaskImage: `url('${activeSvg}')`,
                                  maskImage: `url('${activeSvg}')`,
                                  WebkitMaskRepeat: "repeat",
                                  maskRepeat: "repeat",
                                  WebkitMaskPosition: "center top",
                                  maskPosition: "center top",
                                  WebkitMaskSize: activePreset.id === "none" ? "140px auto" : "70px auto",
                                  maskSize: activePreset.id === "none" ? "140px auto" : "70px auto",
                                }}
                              />
                            )}

                            {/* Message 1 (Incoming from another user with Reply Quote and Reaction from us) */}
                            <div className="relative z-10 self-start max-w-[88%] sm:max-w-[80%] rounded-[16px] rounded-bl-none p-2.5 sm:px-3 sm:py-2 flex flex-col gap-1" style={{ background: customTheme?.incoming || "var(--theme-preview-incoming, #212121)", color: customTheme ? customThemeTextColor({ ...customTheme, outgoingTop: customTheme.incoming || "#212121", outgoingBottom: customTheme.incoming || "#212121" }) : "var(--ui-ink, #fafafa)" }}>
                              <MessageBubbleTail isMine={false} hasTail fillColor={customTheme?.incoming || "var(--theme-preview-incoming, #212121)"} />
                              <ReplyQuote
                                author={t("Александр")}
                                preview={t("Оцени новую тему оформления")}
                                background={customTheme?.replyBackground || "rgba(255,255,255,0.12)"}
                                lineColor={getReplyLineColor(customTheme?.replyBackground || customTheme?.incoming || "#212121", customTheme?.replyLine)}
                                authorColor={customTheme?.replyBackground ? customThemeTextColor({ ...customTheme, outgoingTop: customTheme.replyBackground, outgoingBottom: customTheme.replyBackground }) : activeThemeColor}
                                previewColor={customTheme?.replyBackground ? customThemeTextColor({ ...customTheme, outgoingTop: customTheme.replyBackground, outgoingBottom: customTheme.replyBackground }) : "var(--ui-secondary-ink, #d4d4d8)"}
                              />

                              <div className="text-[13.5px] leading-snug">
                                {t("Как тебе такой дизайн чата?")}</div>

                              {/* Bottom Row: Reaction Pill on Left, Time on Right (Same horizontal level) */}
                              <div className="flex items-center justify-between gap-4 -mb-0.5 mt-0.5">
                                <div
                                  className="inline-flex h-[24px] items-center justify-center gap-1 px-2 rounded-full bg-white/20 text-[12px] font-semibold text-white shadow-sm"
                                  style={customTheme ? customThemeReactionSurface(customTheme, false, true, liveBg.messageThemeEnabled) : undefined}
                                >
                                  <span className="text-[13.5px] leading-none">✨</span>
                                  <span>2</span>
                                </div>

                                <span className="text-[10.5px] text-zinc-400 font-medium select-none">
                                  12:45
                                </span>
                              </div>
                            </div>

                            {/* Message 2 (Outgoing from Us in Theme Colors, without reply quote and without reactions) */}
                            {(() => {
                              const isWhitePreset = false;
                              const useThemeColors = liveBg.messageThemeEnabled !== false;
                              const outgoingBg = customTheme
                                ? customThemeMessageBackground(customTheme, useThemeColors)
                                : useThemeColors
                                  ? activePreset.colors
                                  : (THEME_SOLID_COLOR_MAP[activePreset.id] || "var(--ui-accent-solid, #38bdf8)");

                              return (
                                <div
                                  data-on-color={!customTheme || undefined}
                                  className={cn(
                                    "relative z-10 self-end max-w-[88%] sm:max-w-[78%] rounded-[16px] rounded-br-none px-3.5 pt-2.5 pb-1.5 flex flex-col gap-1",
                                    isWhitePreset
                                      ? "text-zinc-950"
                                      : "text-white"
                                  )}
                                  style={{
                                    background: outgoingBg, color: customTheme ? customThemeTextColor(customTheme) : "#ffffff",
                                  }}
                                >
                                  <div className="flex items-end justify-between gap-3 text-[14px] leading-snug">
                                    <MessageBubbleTail isMine hasTail fillColor={getMessageTailColor({ background: outgoingBg })} />
                                    <span className="font-normal">{t("Выглядит очень стильно и плавно!")}</span>
                                    <div
                                      className={cn(
                                        "flex items-center gap-1 shrink-0 select-none text-[10.5px] font-medium opacity-90 pb-0.5",
                                        isWhitePreset
                                          ? "text-zinc-800"
                                          : "text-white"
                                      )}
                                    >
                                      <span>12:46</span>
                                      <MessageStatusTicks read={true} />
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>

                          {/* Horizontal Theme Swatches List (with onWheel for PC scrolling) */}
                          <HorizontalThemeStrip>
                            <ChatThemeCard create label={t("Создать")} onClick={showCustomThemeEditor} />
                            <AnimatePresence initial={false}>
                              {liveBg.customTheme && (
                                <motion.div
                                  key="custom-theme-card"
                                  className="relative shrink-0 snap-start overflow-hidden"
                                  initial={{ width: 0, height: 112, opacity: 0, marginRight: -10 }}
                                  animate={{ width: 82, height: 112, opacity: 1, marginRight: 0 }}
                                  exit={{ width: 0, height: 112, opacity: 0, marginRight: -10 }}
                                  transition={{ ...PANEL_TRANSITION, duration: PANEL_TRANSITION.duration }}
                                >
                                  <div className="relative w-[82px]">
                                    <ChatThemeCard
                                      pattern={liveBg.customTheme.backgroundMode === "image" ? null : undefined}
                                      label={liveBg.customTheme.name}
                                      incoming={liveBg.customTheme.incoming}
                                      background={customThemeChatBackground(liveBg.customTheme)}
                                      outgoing={customThemeMessageBackground(liveBg.customTheme, liveBg.messageThemeEnabled)}
                                      selected={!!liveBg.customThemeEnabled}
                                      onClick={() => props.onUpdateLiveBackgroundSettings?.({ customThemeEnabled: true })}
                                    />
                                    <ThemeCardActions onEdit={showCustomThemeEditor}
                                        onDelete={() => {
                                          if (themePresetTimerRef.current) {
                                            clearTimeout(themePresetTimerRef.current);
                                            themePresetTimerRef.current = null;
                                          }
                                          if (liveBg.customThemeEnabled) setLocalThemePreset("none");
                                          props.onUpdateLiveBackgroundSettings?.({
                                            customTheme: null,
                                            customThemeEnabled: false,
                                            ...(liveBg.customThemeEnabled ? { neatPreset: "none" as const } : {}),
                                          });
                                        }} />
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                            {appearancePresets.map((preset) => (
                              <motion.div key={preset.id} layout="position" className="shrink-0 snap-start" transition={{ duration: reducedMotion ? 0 : .22, ease: [0.25, 1, 0.5, 1] }}>
                              <ChatThemeCard
                                emoji={preset.icon}
                                label={t(preset.label ?? "")}
                                background={`var(--chat-wallpaper-${preset.id}, ${THEME_BACKDROP_MAP[preset.id]})`}
                                pattern={THEME_SVG_MAP[preset.id]}
                                selected={!liveBg.customThemeEnabled && localThemePreset === preset.id}
                                outgoing={liveBg.messageThemeEnabled !== false ? preset.colors : THEME_SOLID_COLOR_MAP[preset.id]}
                                onClick={() => handleSelectThemePreset(preset.id)}
                              />
                              </motion.div>
                            ))}
                          </HorizontalThemeStrip>
                        </div>
                      );
                    })()}</PrivacySection>











                  <PrivacySection title={t("Темы сообщений")}>
                    {props.dataSaver && <PrivacyToggleRow
                      label={t("Экономия трафика")}
                      description={t("Останавливает автовоспроизведение видео в чатах и анимации эмодзи вне профиля. Уменьшает фоновую загрузку.")}
                      checked={props.dataSaver.enabled}
                      onChange={props.dataSaver.change}
                    />}
                    <PrivacyToggleRow
                      label={t("Жидкое стекло")}
                      description={t("Прозрачные панели с мягким размытием фона. Выключите, чтобы использовать сплошную серую заливку.")}
                      checked={liveBg.transparentVisual}
                      onChange={(val) => props.onUpdateLiveBackgroundSettings?.({ transparentVisual: val })}
                    />

                    <PrivacyToggleRow
                      label={t("Стеклянные сообщения")}
                      description={t("Полупрозрачные сообщения с мягким размытием и оттенком выбранной темы. Для своих и входящих сообщений.")}
                      checked={liveBg.glassMessages === true}
                      onChange={(val) => props.onUpdateLiveBackgroundSettings?.({ glassMessages: val })}
                    />

                    <PrivacyToggleRow
                      label={t("Градиенты сообщений")}
                      description={t("Применять цветовую схему темы к облачкам сообщений")}
                      checked={liveBg.messageThemeEnabled}
                      onChange={(val) => props.onUpdateLiveBackgroundSettings?.({ messageThemeEnabled: val })}
                    />
                  </PrivacySection>
                </div>
              ) : settingsPanelView === "custom-theme" ? (
                <CustomChatThemeEditor
                  initial={liveBg.customTheme || { ...DEFAULT_CUSTOM_CHAT_THEME, name: t(DEFAULT_CUSTOM_CHAT_THEME.name) }}
                  onCancel={() => setSettingsPanelView("chats")}
                  onSave={(theme) => {
                    props.onUpdateLiveBackgroundSettings?.({ customTheme: theme, customThemeEnabled: true });
                    setSettingsPanelView("chats");
                  }}
                />
              ) : settingsPanelView === "security-totp-disable" ? (
                <TotpDisableScreen
                  password={disablePasswordInput} showPassword={showDisablePasswordText}
                  loading={disablePasswordLoading} error={disablePasswordError}
                  onPasswordChange={value => { setDisablePasswordInput(value); setDisablePasswordError(null); }}
                  onTogglePassword={() => setShowDisablePasswordText(value => !value)}
                  onSubmit={event => void handleDisableTotpWithPassword(event)}
                />
              ) : settingsPanelView === "security-totp" ? (
                <div className={cn("p-4 pb-8 flex flex-col", !passwordVerified ? "min-h-[calc(100vh-140px)] justify-center" : "space-y-4")}>
                  {!passwordVerified ? (
                    <SettingsPasswordChallenge
                      description={t("Для управления двухфакторной аутентификацией подтвердите ваш текущий пароль")}
                      onVerified={finishTotpPasswordVerification}
                    />
                  ) : !settingsTotpEnabled ? (
                    /* Step 2: 2FA Setup Screen (when disabled) */
                    <div className="space-y-4 -mt-1 pb-2">
                      <div className="flex flex-col items-center text-center px-2 pt-0 pb-0.5">
                        <div className="mx-auto w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center my-1">
                          <div role="img" aria-label={t("Настройка защиты аккаунта")} className="h-full w-full"><LottieSticker src="/tgs/two-factor-setup-intro.tgs" className="h-full w-full" /></div>
                        </div>
                        <h3 className="text-[17.5px] font-bold text-white tracking-tight">{t("Настройка 2FA")}</h3>
                        <p className="text-[13px] text-zinc-400 max-w-[290px] mt-1 leading-snug">
                          {t("Отсканируйте QR-код в любом TOTP-приложении, например — Google Authenticator")}</p>
                      </div>

                      {settingsTotpQrUrl || internalTotpUri ? (
                        <div className="space-y-4">
                          {/* Minimalist Centered QR Card */}
                          <div className="flex flex-col items-center">
                            <div className="relative mx-auto flex w-fit items-center justify-center overflow-hidden rounded-[30px] bg-white p-2 shadow-[0_18px_45px_rgba(0,0,0,.16)]">
                              <StyledQrCode
                                value={internalTotpUri || settingsTotpQrUrl || ""}
                                label={t("QR-код для 2FA")}
                                fallbackUrl={settingsTotpQrUrl}
                                size={224}
                              />
                            </div>

                            {/* Minimalist key pill for manual entry */}
                            {internalTotpSecret ? (
                              <div className="flex flex-col items-center gap-1.5 mt-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (typeof navigator !== "undefined" && navigator.clipboard) {
                                      void navigator.clipboard.writeText(internalTotpSecret);
                                      showAppToast({
                                        title: t("Ключ скопирован"),
                                        type: "success",
                                        icon: "copy",
                                      });
                                    }
                                  }}
                                  className="inline-flex items-center gap-2 rounded-full bg-transparent active:opacity-70 transition-[color,opacity] px-3.5 py-1.5 text-zinc-300 hover:text-white border-0 cursor-pointer group focus-visible:outline-2 focus-visible:outline-white/60"
                                  title={t("Нажмите, чтобы скопировать ключ")}
                                >
                                  <span className="text-[11px] text-zinc-400 group-hover:text-zinc-300 transition-colors">{t("Ключ:")}</span>
                                  <span className="font-mono text-[12px] font-semibold tracking-wider text-zinc-200 group-hover:text-white transition-colors">
                                    {internalTotpSecret.match(/.{1,4}/g)?.join(" ") || internalTotpSecret}
                                  </span>
                                  <Copy size={12} className="text-zinc-400 group-hover:text-white transition-colors shrink-0 ml-0.5" />
                                </button>
                              </div>
                            ) : null}
                          </div>

                          {/* 6-Digit Code Input Section */}
                          <div className="space-y-3 pt-1">
                            <p className="text-[12.5px] text-zinc-400 text-center font-medium">
                              {t("Введите 6-значный код из приложения:")}</p>

                            <div className="rounded-[18px] border border-white/[0.08] bg-transparent focus-within:border-[var(--ui-accent-solid,#38bdf8)] transition-all px-4 py-3.5">
                              <input
                                type="text"
                                inputMode="numeric"
                                placeholder={t("Код подтверждения")}
                                maxLength={6}
                                value={totpCodeInput}
                                onChange={(e) => {
                                  setTotpCodeInput(e.target.value.replace(/\D/g, "").slice(0, 6));
                                  if (totpError) setTotpError(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" && totpCodeInput.trim().length === 6) {
                                    e.preventDefault();
                                    void confirmTotpCodeInternal();
                                  }
                                }}
                                autoFocus
                                className="w-full bg-transparent text-[15px] font-normal text-white outline-none placeholder:text-zinc-500"
                              />
                            </div>

                            <Button
                              type="button"
                              disabled={settingsTotpLoading || totpCodeInput.trim().length !== 6}
                              onClick={() => void confirmTotpCodeInternal()}
                              className="w-full h-11 rounded-full bg-[var(--ui-accent-solid,#8052d9)] hover:bg-[var(--ui-accent-solid,#8052d9)] hover:brightness-110 text-[color:var(--ui-accent-contrast,#fff)] font-bold text-sm transition-all shadow-md active:scale-98 disabled:opacity-40 cursor-pointer mt-2"
                            >
                              {settingsTotpLoading ? (
                                <Spinner className="h-4 w-4 text-[color:var(--ui-accent-contrast,#fff)] animate-spin" />
                              ) : (
                                t("Подтвердить")
                              )}
                            </Button>
                          </div>
                        </div>
                      ) : totpError ? null : (
                        <div className="flex justify-center py-8">
                          <Spinner className="h-6 w-6 text-zinc-400 animate-spin" />
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Step 3: 2FA Active Screen (when enabled) */
                    <div className="flex flex-col items-center text-center px-2 py-4">
                      <div className="mx-auto w-24 h-24 flex items-center justify-center my-2">
                        <div role="img" aria-label={t("Двухфакторная защита включена")} className="h-full w-full"><LottieSticker src="/tgs/two-factor-setup-done.tgs" className="h-full w-full" /></div>
                      </div>
                      <h3 className="text-[17px] font-bold text-white mt-1">{t("2FA включена")}</h3>
                      <p className="text-[13px] text-zinc-400 max-w-[280px] mt-1.5 leading-snug">
                        {t("Ваш аккаунт защищен. При входе с новых устройств потребуется код из Authenticator.")}</p>

                      <div className="w-full mt-8">
                        <Button
                          type="button"
                          onClick={() => {
                            setDisablePasswordError(null);
                            setDisablePasswordInput("");
                            setShowDisablePasswordText(false);
                            setSettingsPanelView("security-totp-disable");
                          }}
                          className="w-full h-11 rounded-full bg-red-500/15 hover:bg-red-500/25 text-red-400 font-semibold text-sm transition-all border-0 shadow-none"
                        >
                          {t("Отключить двухфакторную аутентификацию")}</Button>
                      </div>
                    </div>
                  )}
                </div>
              ) : settingsPanelView === "security-password" ? (
                /* Dedicated Password Change Screen */
                <div className="p-4 space-y-4 pb-8">
                  <div className="flex flex-col items-center text-center px-2 py-2">
                    <div className="mx-auto w-28 h-28 flex items-center justify-center -my-1">
                      <img src="/gifs/lock-key.gif" alt="🔐" width={112} height={112} loading="eager" decoding="async" fetchPriority="high" className="h-full w-full select-none object-contain" draggable={false} />
                    </div>
                    <h3 className="text-[16.5px] font-bold text-white mt-1">{t("Смена пароля")}</h3>
                    <p className="text-[12.5px] text-zinc-400 max-w-[280px] mt-1 leading-snug">
                      {t("Придумайте надежный пароль длиной не менее 8 символов")}</p>
                  </div>

                  <form autoComplete="off" onSubmit={(e) => { e.preventDefault(); void changePasswordInternal(); }} className="space-y-3">
                    <input
                      type="text"
                      name="username"
                      autoComplete="username"
                      value={selfProfile?.email || selfProfile?.link || ""}
                      readOnly
                      tabIndex={-1}
                      aria-hidden="true"
                      className="hidden"
                    />
                    <div className="rounded-[18px] border border-white/[0.08] bg-transparent focus-within:border-[var(--ui-accent-solid,#38bdf8)] transition-all px-4 py-3.5">
                      <input
                        type="password"
                        name="current-password"
                        autoComplete="current-password"
                        value={oldPasswordInput}
                        onChange={(e) => setOldPasswordInput(e.target.value)}
                        placeholder={t("Текущий пароль")}
                        className="w-full bg-transparent text-[15px] font-normal text-white placeholder:text-zinc-500 outline-none"
                      />
                    </div>

                    <div className="rounded-[18px] border border-white/[0.08] bg-transparent focus-within:border-[var(--ui-accent-solid,#38bdf8)] transition-all px-4 py-3.5">
                      <input
                        type="password"
                        name="new-password"
                        autoComplete="new-password"
                        value={newPasswordInput}
                        onChange={(e) => setNewPasswordInput(e.target.value)}
                        placeholder={t("Новый пароль")}
                        className="w-full bg-transparent text-[15px] font-normal text-white placeholder:text-zinc-500 outline-none"
                      />
                    </div>

                    <div className="rounded-[18px] border border-white/[0.08] bg-transparent focus-within:border-[var(--ui-accent-solid,#38bdf8)] transition-all px-4 py-3.5">
                      <input
                        type="password"
                        name="confirm-password"
                        autoComplete="new-password"
                        value={confirmPasswordInput}
                        onChange={(e) => setConfirmPasswordInput(e.target.value)}
                        placeholder={t("Повторите новый пароль")}
                        className="w-full bg-transparent text-[15px] font-normal text-white placeholder:text-zinc-500 outline-none"
                      />
                    </div>

                    {passwordError ? <p className="text-xs font-semibold text-red-400 px-1">{t(passwordError ?? "")}</p> : null}
                    {passwordSuccess ? <p className="text-xs font-semibold text-green-400 px-1">{passwordSuccess}</p> : null}

                    <Button
                      type="submit"
                      disabled={passwordLoading || !oldPasswordInput || !newPasswordInput || !confirmPasswordInput}
                      className="w-full h-11 rounded-full bg-[var(--ui-accent-solid,#8052d9)] hover:bg-[var(--ui-accent-solid,#8052d9)] hover:brightness-110 text-[color:var(--ui-accent-contrast,#fff)] font-bold text-sm mt-2 transition-all shadow-md active:scale-98 cursor-pointer"
                    >
                      {passwordLoading ? <Spinner className="h-4 w-4 text-[color:var(--ui-accent-contrast,#fff)]" /> : t("Обновить пароль")}
                    </Button>
                  </form>
                </div>
              ) : settingsPanelView === "security-email" ? (
                <EmailChangePanel
                  key={selfProfile?.id}
                  passwordVerified={passwordVerified}
                  onPasswordVerified={grantPasswordVerification}
                  onPasswordExpired={clearPasswordVerification}
                  onChanged={email => {
                    props.setSelfProfile?.((previous: SelfProfile | null) =>
                      previous && previous.id === selfProfile?.id ? { ...previous, email } : previous
                    );
                    emailChanged.current = true;
                    setSettingsPanelView((view: SettingsPanelView) => view === "security-email" ? "privacy" : view);
                    showAppToast({ type: "success", title: t("Почта успешно изменена") });
                  }}
                />
              ) : settingsPanelView === "sessions" ? (
                <div data-settings-sessions className="p-4 space-y-4 pb-8">
                  {/* Top Banner + Connect Desktop Device */}
                  <div className="flex flex-col items-center text-center px-4 pt-3 pb-1">
                    <div className="mx-auto w-24 h-24 flex items-center justify-center">
                      <img
                        src="/gifs/guy-with-laptop-1.gif"
                        alt={t("Сеансы")}
                        className="w-full h-full object-contain pointer-events-none select-none"
                        loading="eager"
                        decoding="async"
                      />
                    </div>
                    <p className="text-[13px] text-zinc-300 font-medium text-center max-w-[280px] mx-auto mt-2 leading-snug select-none">
                      {t("Вы можете зайти в приложение Eclipse для компьютера или браузера с помощью QR-кода")}</p>
                    <Button
                      type="button"
                      onClick={() => setSettingsPanelView("scan-qr")}
                      className="eclipse-accent-button mt-4 h-11 w-full rounded-full font-semibold text-[14px] shadow-none active:scale-[0.98]"
                    >
                      {t("Подключить устройство")}</Button>
                  </div>

                  {/* Current Session Section Merged with End Other Sessions */}
                  {(() => {
                    const current = settingsSessions.find((s: any) => s.id === settingsCurrentSessionId);
                    const others = settingsSessions.filter((s: any) => s.id !== (current?.id ?? settingsCurrentSessionId));
                    return (
                      <>
                        {current ? (
                          <PrivacySection title={t("Это устройство")}>
                            <button type="button"
                              onClick={event => openSessionDetail(current, event.currentTarget)}
                              className={cn(
                                "flex w-full text-left h-[62px] items-center gap-3.5 px-4 cursor-pointer hover:bg-white/[0.04] transition-colors",
                                others.length > 0 ? "rounded-t-[18px]" : "rounded-[18px]",
                              )}
                            >
                              <SettingsSessionIcon userAgent={current.userAgent} />
                              <div className="min-w-0 flex-1">
                                <span className="block truncate text-[14.5px] font-semibold text-zinc-100">
                                  {deriveSettingsDeviceName(current.userAgent)}
                                </span>
                                <span className="block truncate text-[12px] text-zinc-400">
                                  {deriveSettingsOS(current.userAgent)} • {formatSessionIp(current.ip)} {t(" • В сети")}</span>
                              </div>
                            </button>
                            {others.length > 0 ? (
                              <div className="px-3 pb-3 pt-1">
                                <button
                                  type="button"
                                  disabled={Boolean(settingsEndingSessionId)}
                                  onClick={() => setConfirmEndAllSessions(true)}
                                  className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-red-500/[0.11] px-4 text-[13.5px] font-semibold text-[#ff5449] transition-[background-color,transform,opacity] hover:bg-red-500/[0.17] active:scale-[0.985] border-0 outline-none disabled:opacity-50 cursor-pointer [html.light_&]:bg-red-500/[0.09] [html.light_&]:text-[#d9382e] [html.light_&]:hover:bg-red-500/[0.14]"
                                >
                                  {endingAllSessions ? <Spinner className="h-4 w-4 text-current animate-spin" /> : null}
                                  <span>{endingAllSessions ? t("Завершаем сеансы…") : t("Завершить другие сеансы")}</span>
                                </button>
                              </div>
                            ) : null}
                          </PrivacySection>
                        ) : null}

                        {settingsSessionsLoading ? (
                          <div className="flex h-20 items-center justify-center">
                            <Spinner className="h-5 w-5 text-zinc-400" />
                          </div>
                        ) : others.length > 0 ? (
                          <PrivacySection title={t("Активные сеансы")}>
                            {others.map((session: any) => {
                              const online = isSessionOnline(session);
                              return (
                                <button type="button"
                                  key={session.id}
                                  onClick={event => openSessionDetail(session, event.currentTarget)}
                                  className="flex w-full text-left h-[60px] items-center gap-3.5 px-4 cursor-pointer hover:bg-white/[0.04] transition-colors rounded-[14px]"
                                >
                                  <SettingsSessionIcon userAgent={session.userAgent} />
                                  <div className="min-w-0 flex-1">
                                    <span className="block truncate text-[14px] font-semibold text-zinc-100">
                                      {deriveSettingsDeviceName(session.userAgent)}
                                    </span>
                                    <span className="block truncate text-[12px] text-zinc-400">
                                      {deriveSettingsOS(session.userAgent)} • {formatSessionIp(session.ip)} • {online ? (
                                        <span className="text-emerald-400 font-medium">{t("В сети")}</span>
                                      ) : (
                                        formatSettingsSessionTime(session.lastSeenAt ?? session.createdAt)
                                      )}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </PrivacySection>
                        ) : null}
                      </>
                    );
                  })()}
                  {sessionsError && <div role="alert" className="rounded-[20px] bg-white/[0.04] px-4 py-3 text-[13px] leading-5 text-zinc-300">
                    {t(sessionsError ?? "")}<button type="button" onClick={() => void loadSessionsInternal()} className="mt-2 block font-semibold text-white cursor-pointer">{t("Обновить список")}</button>
                  </div>}
                </div>
              ) : settingsPanelView === "qr" ? (
                <ProfileQrPanel selfProfile={selfProfile ?? null} onBack={() => setSettingsPanelView("main")} onClose={() => setSettingsPanelView("main")} />
              ) : settingsPanelView === "scan-qr" ? (
                <SessionQrScanner
                  onCancel={() => setSettingsPanelView("sessions")}
                  onSuccess={() => {
                    void loadSessionsInternal();
                    setSettingsPanelView("sessions");
                  }}
                />
              ) : settingsPanelView === "storage" ? (
                /* Sleek Minimalist Storage & Data Screen */
                <div data-storage-panel className="flex flex-col p-4 space-y-4 pb-32 sm:pb-12 select-none overflow-y-auto no-scrollbar">
                  {/* Top Donut Chart Hero */}
                  <div className="flex flex-col items-center text-center px-2 pt-2">
                    {/* SVG Donut Chart with glowing segments - Larger size */}
                    <div className="relative w-48 h-48 sm:w-52 sm:h-52 mx-auto flex items-center justify-center">
                      <StorageUsageRing categories={storageCategories} />

                      {/* Donut Center text - clean only */}
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <span className="text-[23px] sm:text-[25px] font-bold text-[color:var(--ui-ink,#f4f4f5)] tracking-tight leading-none">
                          {storageLoading ? "…" : storageError ? "—" : formatCacheBytes(storageTotalBytes, locale)}
                        </span>
                      </div>
                    </div>

                    <h3 className="mt-3.5 text-[18px] font-semibold text-white tracking-tight">
                      {t("Использование памяти")}</h3>

                    <p className="mt-1 text-[13px] text-zinc-400 max-w-[280px] leading-normal font-normal">
                      {storageError ? t("Не удалось подсчитать кэш.") : storageLoading ? t("Подсчёт кэша…") : t("Сохранённые на этом устройстве копии.")}</p>
                  </div>

                  {/* Categories Breakdown Card - Smooth Solid/Glass, No harsh borders */}
                  <div className="rounded-[24px] bg-white/[0.04] p-1.5 shadow-md space-y-0.5">
                    {storageCategories.map((cat) => {
                      return (
                        <div
                          key={cat.id}
                          data-storage-category={cat.id}
                          onClick={() => {
                            setStorageCategories((prev) =>
                              prev.map((item) => (item.id === cat.id ? { ...item, checked: !item.checked } : item))
                            );
                          }}
                          className="flex items-center justify-between p-3 rounded-[16px] transition-colors hover:bg-white/[0.04] active:scale-[0.99] cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {/* Round Checkbox */}
                            <div
                              className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-white transition-all shadow-sm"
                              style={{
                                backgroundColor: cat.checked ? cat.color : "rgba(255,255,255,0.12)",
                              }}
                            >
                              {cat.checked && <Check size={13} strokeWidth={3} />}
                            </div>

                            <div className="min-w-0">
                              <span className="text-[14.5px] font-medium text-white">
                                {t(cat.label ?? "")}
                                <span className="font-normal text-zinc-400 text-[13px] ml-1.5">
                                  {cat.bytes > 0 && cat.percent === 0 ? `<${new Intl.NumberFormat(locale).format(0.1)}` : new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(cat.percent)}%
                                </span>
                              </span>
                            </div>
                          </div>

                          <span className="text-[14px] font-normal text-zinc-300">
                            {formatCacheBytes(cat.bytes, locale)}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Primary Clear Cache Action Button */}
                  <div className="space-y-2.5 pt-1">
                    <button
                      type="button"
                      disabled={storageCleaning || storageLoading || storageError || selectedStorageSize <= 0}
                      onClick={handleCleanStorageCache}
                      className="w-full flex items-center justify-center h-11 rounded-full bg-[var(--ui-accent-solid,#8052d9)] text-[color:var(--ui-accent-contrast,#fff)] hover:brightness-110 active:scale-[0.985] font-semibold text-[14.5px] shadow-[0_4px_16px_rgba(0,0,0,0.3)] transition-all disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                    >
                      {storageCleaning ? (
                        <Spinner className="h-5 w-5 text-[color:var(--ui-accent-contrast,#fff)] animate-spin" />
                      ) : (
                        <span>
                          {selectedStorageSize > 0
                            ? t("Очистить кэш {0}", { 0: formatCacheBytes(selectedStorageSize, locale) })
                            : t("Кэш пуст")}
                        </span>
                      )}
                    </button>

                    <p className="px-4 text-center text-[12px] text-zinc-400 leading-relaxed">
                      {t("Все медиа останутся на сервере Eclipse, при необходимости Вы сможете загрузить их снова.")}</p>
                  </div>
                </div>
              ) : settingsPanelView === "language" ? (
                /* Telegram-styled Language Screen */
                <div className="flex flex-col p-4 space-y-4 pb-32 sm:pb-12 select-none overflow-y-auto no-scrollbar">
                  <div className="overflow-hidden rounded-[20px] bg-white/[0.04] p-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.12)] space-y-0.5">
                    {[
                      { id: "ru" as const, name: "Русский", sub: "Russian" },
                      { id: "en" as const, name: "English", sub: "English" },
                    ].map((langItem) => {
                      const isSelected = locale === langItem.id;
                      return (
                        <button
                          key={langItem.id}
                          type="button"
                          onClick={() => setLocale(langItem.id)}
                          className={cn(
                            "w-full rounded-[14px] flex min-h-[56px] items-center gap-3.5 px-3.5 py-2.5 text-left transition-colors cursor-pointer",
                            isSelected ? "bg-white/[0.04]" : "hover:bg-white/[0.04] active:scale-[0.99]"
                          )}
                        >
                          {/* Telegram-style Radio Button linked to active theme accent */}
                          <div
                            className={cn(
                              "h-5 w-5 rounded-full border-2 flex items-center justify-center transition-all shrink-0",
                              isSelected
                                ? "border-[color:var(--ui-accent-solid,#38bdf8)]"
                                : "border-zinc-600"
                            )}
                          >
                            <div
                              className={cn(
                                "h-2.5 w-2.5 rounded-full transition-transform",
                                isSelected
                                  ? "scale-100 bg-[var(--ui-accent-solid,#38bdf8)]"
                                  : "scale-0 bg-transparent"
                              )}
                            />
                          </div>

                          <div className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] font-medium text-white leading-snug">
                              {langItem.name}
                            </span>
                            <span className="block truncate text-[12.5px] text-zinc-400 leading-snug">
                              {langItem.sub}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </motion.div>
        </PanelNavigation>
        </motion.div>
      </PanelPresenceFrame>
    )}
      </AnimatePresence>
    </AnimatePresence>

      {/* Detailed session information */}
      <Dialog.Root open={Boolean(isOpen && settingsPanelView === "sessions" && selectedSessionDetail && sessionDetailOpen)}
        onOpenChange={setSessionDetailOpen}>
        <Dialog.Portal>
          <Dialog.Overlay data-session-detail-scrim className={sessionDetailStyles.scrim} />
          {selectedSessionDetail && <Dialog.Content
            data-app-panel data-session-detail aria-describedby={undefined}
            className={cn("flex flex-col gap-4 px-6 pt-6 text-white outline-none", sessionDetailStyles.dialog)}
            style={{
              "--app-panel-background": "var(--material-panel-solid,#1c1c1f)",
              "--app-panel-filter": "none",
              "--app-panel-sheen": "none",
              backgroundColor: "var(--material-panel-solid,#1c1c1f)",
            } as CSSProperties}
            onOpenAutoFocus={event => {
              event.preventDefault();
              sessionDetailHeading.current?.focus({ preventScroll: true });
            }}
            onCloseAutoFocus={event => {
              event.preventDefault();
              const opener = sessionDetailOpener.current;
              if (opener?.isConnected) opener.focus({ preventScroll: true });
              else document.querySelector<HTMLElement>("[data-settings-sessions] button")?.focus({ preventScroll: true });
            }}
          >
              <Dialog.Title ref={sessionDetailHeading} tabIndex={-1} className="sr-only">{t("Информация о сеансе")}</Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" className={cn("sr-only", sessionDetailStyles.keyboardClose)}>
                  {t("Закрыть")}
                </button>
              </Dialog.Close>
              <div className="flex flex-col items-center text-center mt-1 mb-1">
                <div className="grid h-16 w-16 place-items-center rounded-[18px] bg-white/[0.08] text-zinc-100 border-0 outline-none shadow-sm mb-3">
                  <SettingsSessionIconLarge userAgent={selectedSessionDetail.userAgent} />
                </div>
                <h4 className="text-[17px] font-bold text-white">
                  {deriveSettingsDeviceName(selectedSessionDetail.userAgent)}
                </h4>
                <p className="text-[12.5px] text-zinc-400 font-normal mt-0.5">
                  {isSessionOnline(selectedSessionDetail) ? t("в сети") : t("не в сети")}
                </p>
              </div>

              <div className="overflow-hidden rounded-[20px] bg-white/[0.04] p-3.5 shadow-inner space-y-2.5 text-[13px]">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">{t("Операционная система")}</span>
                  <span className="font-semibold text-zinc-100">
                    {deriveSettingsOS(selectedSessionDetail.userAgent)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">{t("Браузер / Клиент")}</span>
                  <span className="font-semibold text-zinc-100">
                    {deriveSettingsBrowser(selectedSessionDetail.userAgent)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="shrink-0 text-zinc-400">{t("IP-адрес")}</span>
                  <span className="min-w-0 break-all text-right font-semibold font-mono text-zinc-300 text-[12px]">
                    {formatSessionIp(selectedSessionDetail.ip)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">{t("Время входа")}</span>
                  <span className="font-semibold text-zinc-100 text-[12.5px]">
                    {formatSettingsSessionTime(selectedSessionDetail.createdAt)}
                  </span>
                </div>
                {selectedSessionDetail.lastSeenAt ? (
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">{t("Последняя активность")}</span>
                    <span className="font-semibold text-zinc-100 text-[12.5px]">
                      {isSessionOnline(selectedSessionDetail)
                        ? t("в сети")
                        : formatSettingsSessionTime(selectedSessionDetail.lastSeenAt)}
                    </span>
                  </div>
                ) : null}
              </div>

              {selectedSessionDetail.id !== settingsCurrentSessionId ? (
                <Button
                  type="button"
                  disabled={settingsEndingSessionId === selectedSessionDetail.id}
                  onClick={async () => {
                    if (await endSessionInternal(selectedSessionDetail.id)) setSessionDetailOpen(false);
                  }}
                  className="mt-1 h-11 w-full rounded-full border-0 bg-red-500/15 text-[13.5px] font-semibold text-red-400 shadow-none transition-colors hover:bg-red-500/25 cursor-pointer"
                >
                  {settingsEndingSessionId === selectedSessionDetail.id ? <Spinner className="h-4 w-4 text-red-400 animate-spin" /> : t("Завершить сеанс")}
                </Button>
              ) : null}
              {sessionsError && <p role="alert" className="text-[13px] leading-5 text-zinc-300">{t(sessionsError ?? "")}</p>}
          </Dialog.Content>}
        </Dialog.Portal>
      </Dialog.Root>



      {/* Logout Confirmation Modal */}
      <ConfirmationSheet open={confirmEndAllSessions} onOpenChange={setConfirmEndAllSessions}
        title={t("Завершить другие сеансы?")} description={t("Другие устройства выйдут из аккаунта. Этот сеанс останется активным.")}
        actionLabel={t("Завершить сеансы")} actionIcon={LogOut} onAction={() => void endAllOtherSessionsInternal()}
        actionDisabled={Boolean(settingsEndingSessionId)} zIndex={340} />
      <ConfirmationSheet
        open={showLogoutConfirmModal}
        onOpenChange={setShowLogoutConfirmModal}
        title={t("Выйти из аккаунта?")}
        description={t("Вы действительно хотите завершить текущую сессию и выйти?")}
        actionLabel={loggingOut ? t("Выход...") : t("Выйти")}
        actionIcon={LogOut}
        actionDisabled={loggingOut}
        cancelLabel={t("Отмена")}
        onAction={async () => {
          setShowLogoutConfirmModal(false);
          await logoutFromSettings();
        }}
        zIndex={300}
      />

      {/* Avatar Media Viewer Modal (Telegram-style Lightbox) */}
      {(showAvatarViewer || avatarViewerMounted) ? <AvatarMediaViewerModal
        open={Boolean(showAvatarViewer && isRealMediaAvatar(selfProfile?.avatarUrl))}
        onClose={() => setShowAvatarViewer(false)}
        mediaUrl={selfProfile?.avatarUrl}
        title={selfProfile?.displayName ?? t("Профиль")}
        timestamp={selfProfile?.avatarUploadedAt || selfProfile?.updatedAt || selfProfile?.createdAt}
        fallbackText={(selfProfile?.displayName ?? "U").slice(0, 1)}
        isDeleting={deletingAvatar}
        onDelete={async () => {
          try {
            setDeletingAvatar(true);
            await apiRequest("/api/settings/profile", {
              method: "PATCH",
              body: JSON.stringify({ avatarUrl: null }),
            });
            setSettingsEditDraft((prev: any) => ({ ...prev, avatarUrl: null }));
            if (props.setSelfProfile) {
              props.setSelfProfile((prev: any) => prev ? { ...prev, avatarUrl: null } : prev);
            }
            if (props.onSaveProfile) {
              await props.onSaveProfile({ avatarUrl: null });
            }
            setShowAvatarViewer(false);
            showAppToast({
              title: t("Фотография профиля удалена"),
              type: "success",
            });
          } catch (err) {
            console.error("Failed to delete avatar:", err);
            showAppToast({
              title: t("Не удалось удалить фотографию"),
              type: "error",
            });
          } finally {
            setDeletingAvatar(false);
          }
        }}
        zIndex={350}
      /> : null}

      {(collectibleModalUsername || collectibleMounted) ? <CollectibleUsernameModal
        isOpen={Boolean(collectibleModalUsername)}
        username={collectibleModalUsername}
        onClose={() => setCollectibleModalUsername(null)}
        showToast={showAppToast}
        isSelf={true}
        ownerName={selfProfile?.displayName}
        ownerAvatarUrl={selfProfile?.avatarUrl}
        ownerLink={selfProfile?.link}
      /> : null}

      {/* Telegram Duck Cache Cleaning Modal (Centered on Desktop, Bottom Sheet on Mobile) */}
      <AnimatePresence>
        {cleaningProgressModal ? (
          <motion.div
            className="fixed inset-0 z-[360] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 select-none"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: .15 }}
          >
            <motion.div
              data-app-panel data-liquid-glass className="relative w-full sm:max-w-[340px] rounded-t-[32px] sm:rounded-[32px] bg-[#1c1c1e] p-6 pb-8 border-0 ring-0 shadow-[0_24px_60px_rgba(0,0,0,0.65)] text-white flex flex-col items-center text-center"
              initial={{ y: 60, opacity: 0, scale: 0.95 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 50, opacity: 0, scale: 0.95 }}
              transition={PANEL_TRANSITION}
            >
              {/* Real Telegram Utya duck with broom (Lottie) */}
              <div className="relative w-32 h-32 flex items-center justify-center">
                <LottieSticker
                  src="/stickers/utyan-cache.json"
                  className="w-full h-full"
                />
              </div>

              {/* Progress Percentage */}
              <div className="mt-3">
                <span className="text-[22px] font-bold text-white tracking-tight leading-none">
                  {cleaningProgressPercent}%
                </span>
              </div>

              {/* Description */}
              <p className="mt-2 text-[13px] text-zinc-400 max-w-[240px] leading-relaxed font-normal">
                {t("Пожалуйста, не закрывайте это окно до завершения очистки кэша.")}</p>

              {/* Bottom Slim Progress Bar */}
              <div className="mt-6 h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-white rounded-full transition-all duration-75 ease-out"
                  style={{ width: `${cleaningProgressPercent}%` }}
                />
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

    </>
  );
}, (previous, next) => {
  if (!previous.isOpen && !next.isOpen) {
    return previous.selfProfile === next.selfProfile
      && previous.isDesktop === next.isDesktop
      && previous.uiAccentStyle === next.uiAccentStyle;
  }
  const keys = Object.keys(next);
  return keys.length === Object.keys(previous).length && keys.every(key => Object.is(previous[key], next[key]));
});
