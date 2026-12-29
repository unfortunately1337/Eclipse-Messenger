"use client";

import { useTheme } from "next-themes";

import { customThemeTextColor } from "@/lib/client/custom-chat-theme";

import { type CSSProperties, useCallback, useEffect, useMemo, useState } from "react";

import { toastVisualStyle, getPanelVisualStyle, getChatHeaderVisualStyle, getComposerVisualStyle } from "@/lib/client/panel-visual";

import { getReplyLineColor } from "@/lib/reply-colors";

import {
  getMineMessageGradientByPreset,
  getMineMessageSolidSurfaceByPreset,
  getReplyPreviewSurfaceByPreset,
  getUnreadBadgeStyleByPreset,
  getMineReactionSurfaceByPreset,
  getComposerSendSurfaceByPreset,
  getUiAccentTokensByPreset
} from "../theme";

import { renderCommunityBannersView } from "../chat-lifecycle";

import type { ChatPageStateModel } from "./useChatPageState";

export interface ChatAppearanceSources {
  page: Pick<ChatPageStateModel, "activeCustomTheme" | "transparentVisual" | "t"> & {
    notificationAndContacts: Pick<ChatPageStateModel["notificationAndContacts"], "messageThemeEnabled" | "liveBackgroundPreset" | "liveBackgroundOpacity">;
    conversation: Pick<ChatPageStateModel["conversation"], "activeConversation">;
    account: Pick<ChatPageStateModel["account"], "selfId" | "selfProfile">;
    panels: Pick<ChatPageStateModel["panels"], "isDesktop">;

  };
}

export interface ChatAppearanceModel {
  mineMessageGradientStyle: React.CSSProperties | undefined;
  mineMessageClassName: "text-white shadow-[0_1px_2px_rgba(0,0,0,0.22)] ring-1 ring-white/[0.04]" | "bg-white text-zinc-950 shadow-[0_1px_2px_rgba(0,0,0,0.18)]";
  incomingMessageClassName: "bg-[var(--incoming-message-background,#212121)] text-[color:var(--incoming-message-text,#fafafa)] shadow-[0_1px_2px_rgba(0,0,0,0.24)] border-0";
  mineReplyPreviewThemeStyle: React.CSSProperties | undefined;
  unreadBadgeThemeStyle: React.CSSProperties | undefined;
  composerSendButtonStyle: React.CSSProperties;
  composerSendButtonToneClassName: "bg-white text-zinc-950 hover:!bg-[#e4e4e7] active:!bg-[#d4d4d8] shadow-[0_10px_24px_rgba(0,0,0,0.22)] transition-colors duration-150" | "text-white hover:brightness-90 hover:saturate-110 active:brightness-75 shadow-[0_10px_24px_rgba(0,0,0,0.28)] transition-[filter,transform] duration-150";
  uiAccentStyle: React.CSSProperties;
  chatActionPanelThemeStyle: React.CSSProperties | undefined;
  composerInputThemeStyle: React.CSSProperties;
  emptyChatPanelThemeStyle: React.CSSProperties;
  dateSeparatorThemeStyle: React.CSSProperties;
  renderCommunityBanners: () => React.JSX.Element | null;
  chatHeaderThemeStyle: React.CSSProperties;
  chatProfileSectionThemeStyle: React.CSSProperties | undefined;
  themedModalBackdropClassName: "bg-black/75" | "bg-black/45";
}

/** Owns this stage of the chat lifecycle; cleanup and hook order match the page. */
export function useChatAppearance(sources: ChatAppearanceSources): ChatAppearanceModel {
  const { resolvedTheme } = useTheme();
  // Match the server's first render before applying the locally saved theme.
  // React does not repair mismatched inline styles during hydration.
  const [themeMounted, setThemeMounted] = useState(false);
  useEffect(() => { setThemeMounted(true); }, []);
  const light = themeMounted && resolvedTheme === "light";
  const { activeCustomTheme, transparentVisual, t } = sources.page;
  const { messageThemeEnabled, liveBackgroundPreset, liveBackgroundOpacity } = sources.page.notificationAndContacts;
  const { activeConversation } = sources.page.conversation;
  const { selfId, selfProfile } = sources.page.account;
  const { isDesktop } = sources.page.panels;

  const mineMessageGradientStyle = useMemo<CSSProperties | undefined>(() => {
    const gradient = getMineMessageGradientByPreset(liveBackgroundPreset);
    const colors = gradient?.match(/#[\da-f]{6}\b/gi);
    const solid = activeCustomTheme?.outgoingBottom ?? getMineMessageSolidSurfaceByPreset(liveBackgroundPreset)?.backgroundColor;
    const top = activeCustomTheme?.outgoingTop ?? (liveBackgroundPreset === "none" ? "var(--default-message-top, #a78bfa)" : colors?.[0]);
    const bottom = activeCustomTheme?.outgoingBottom ?? (liveBackgroundPreset === "none" ? "var(--default-message-tail, #7c4edc)" : colors?.[1]);
    if (!solid || !top || !bottom) return { backgroundColor: solid, color: "#ffffff" };
    const blend = (color: string) => "color-mix(in srgb, " + color + " var(--message-gradient-strength), " + solid + ")";
    return {
      backgroundImage: "linear-gradient(180deg, " + blend(top) + ", " + blend(bottom) + ")",
      "--eclipse-gradient-tail": blend(bottom),
      color: activeCustomTheme ? customThemeTextColor(activeCustomTheme) : "#ffffff",
    } as CSSProperties;
  }, [liveBackgroundPreset, activeCustomTheme]);

  const mineMessageClassName = activeCustomTheme || liveBackgroundPreset !== "none"
    ? "text-white shadow-[0_1px_2px_rgba(0,0,0,0.22)] ring-1 ring-white/[0.04]"
    : "bg-white text-zinc-950 shadow-[0_1px_2px_rgba(0,0,0,0.18)]";

  const incomingMessageClassName = "bg-[var(--incoming-message-background,#212121)] text-[color:var(--incoming-message-text,#fafafa)] shadow-[0_1px_2px_rgba(0,0,0,0.24)] border-0";

  const mineReplyPreviewThemeStyle = useMemo<CSSProperties | undefined>(() => {
    return getReplyPreviewSurfaceByPreset(liveBackgroundPreset);
  }, [liveBackgroundPreset, activeCustomTheme]);

  const unreadBadgeThemeStyle = useMemo<CSSProperties | undefined>(() => {
    return getUnreadBadgeStyleByPreset(liveBackgroundPreset);
  }, [liveBackgroundPreset]);

  const mineReactionThemeStyle = useMemo<CSSProperties | undefined>(() => {
    return getMineReactionSurfaceByPreset(liveBackgroundPreset);
  }, [liveBackgroundPreset]);

  const composerSendButtonStyle = useMemo<CSSProperties>(() => {
    if (light || liveBackgroundPreset === "none") return { backgroundColor: "var(--ui-accent-solid)", backgroundImage: "none", color: "var(--ui-accent-contrast)", boxShadow: "0 4px 14px var(--ui-accent-glow)" };
    return {
      ...getComposerSendSurfaceByPreset(liveBackgroundPreset, messageThemeEnabled),
      boxShadow: "0 12px 28px rgba(0,0,0,0.28)",
    };
  }, [liveBackgroundPreset, messageThemeEnabled, light]);

  const composerSendButtonToneClassName = "text-white hover:brightness-90 hover:saturate-110 active:brightness-75 shadow-[0_10px_24px_rgba(0,0,0,0.28)] transition-[filter,transform] duration-150";

  const uiAccentStyle = useMemo<CSSProperties>(() => {
    const accent = getUiAccentTokensByPreset(liveBackgroundPreset, light, activeCustomTheme);
    const outgoingBackground = String(mineMessageGradientStyle?.backgroundImage || mineMessageGradientStyle?.background || mineMessageGradientStyle?.backgroundColor || "#ffffff");
    const stops = outgoingBackground.match(/#[\da-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/gi);
    const defaultTop = light ? "#45b77b" : "#a78bfa", defaultBottom = light ? "#228855" : "#7c4edc";
    return {
      "--message-glass-accent-top": activeCustomTheme?.outgoingTop || (liveBackgroundPreset === "none" ? defaultTop : stops?.[0] || accent.solid),
      "--message-glass-accent-bottom": activeCustomTheme?.outgoingBottom || (liveBackgroundPreset === "none" ? defaultBottom : stops?.[stops.length - 1] || accent.solid),
      "--incoming-message-background": activeCustomTheme?.incoming || (light ? "#ffffff" : "#212121"),
      "--incoming-message-text": activeCustomTheme ? customThemeTextColor({ ...activeCustomTheme, outgoingTop: activeCustomTheme.incoming || "#212121", outgoingBottom: activeCustomTheme.incoming || "#212121" }) : light ? "#17212b" : "#fafafa",
      "--outgoing-message-text": activeCustomTheme ? customThemeTextColor(activeCustomTheme) : "#ffffff",
      "--voice-control-accent": activeCustomTheme?.outgoingBottom || accent.solid,
      "--voice-control-contrast": activeCustomTheme ? customThemeTextColor({ ...activeCustomTheme, outgoingTop: activeCustomTheme.outgoingBottom }) : accent.contrast,
      "--reply-preview-background": activeCustomTheme?.replyBackground,
      "--reply-preview-line-incoming": getReplyLineColor(activeCustomTheme?.replyBackground || activeCustomTheme?.incoming || "#212121", activeCustomTheme?.replyLine),
      "--reply-preview-line-outgoing": getReplyLineColor(activeCustomTheme?.replyBackground || outgoingBackground, activeCustomTheme?.replyLine),
      "--reply-preview-text": activeCustomTheme?.replyBackground ? customThemeTextColor({ ...activeCustomTheme, outgoingTop: activeCustomTheme.replyBackground, outgoingBottom: activeCustomTheme.replyBackground }) : undefined,
      "--call-ambient-background": outgoingBackground,
      "--ui-accent-text": accent.text,
      "--ui-accent-solid": accent.solid,
      "--ui-accent-contrast": accent.contrast,
      "--ui-accent-bg": accent.surface,
      "--ui-accent-bg-strong": accent.surfaceStrong,
      "--ui-accent-ring": accent.ring,
      "--ui-accent-glow": accent.glow,
    } as CSSProperties;
  }, [liveBackgroundPreset, activeCustomTheme, mineMessageGradientStyle, light]);

  useEffect(() => {
    const root = document.documentElement;
    const accent = getUiAccentTokensByPreset(liveBackgroundPreset, light, activeCustomTheme);
    const values = { text: accent.text, solid: accent.solid, contrast: accent.contrast, bg: accent.surface, "bg-strong": accent.surfaceStrong, ring: accent.ring, glow: accent.glow };
    for (const [key,value] of Object.entries(values)) root.style.setProperty("--ui-accent-"+key, value);
    root.dataset.colorPreset = liveBackgroundPreset;
    return () => { for (const key of Object.keys(values)) root.style.removeProperty("--ui-accent-"+key); delete root.dataset.colorPreset; };
  }, [liveBackgroundPreset, light, activeCustomTheme]);

  const chatActionPanelThemeStyle = toastVisualStyle;

  const composerInputThemeStyle = useMemo<CSSProperties>(() => getComposerVisualStyle(transparentVisual), [transparentVisual]);

  const emptyChatPanelThemeStyle = useMemo<CSSProperties>(() => {
    return {
      backgroundColor: "rgba(24, 24, 24, 0.72)",
      borderColor: "rgba(255,255,255,0.08)",
      boxShadow: "0 14px 34px rgba(0,0,0,0.24), inset 0 1px 0 rgba(255,255,255,0.055)",
      backdropFilter: "blur(16px) saturate(1.05)",
      WebkitBackdropFilter: "blur(16px) saturate(1.05)",
      ...getPanelVisualStyle(transparentVisual),
    };
  }, [transparentVisual]);

  const dateSeparatorThemeStyle = useMemo<CSSProperties>(() => ({
    ...composerInputThemeStyle,
    border: transparentVisual ? "1px solid var(--material-border, rgba(255,255,255,0.08))" : "1px solid transparent",
    boxShadow: light ? "0 2px 6px rgba(31,65,94,.08)" : transparentVisual ? "0 3px 12px rgba(0,0,0,0.18), inset 0 1px 0 rgba(255,255,255,0.055)" : "0 3px 12px rgba(0,0,0,0.18)",
  }), [composerInputThemeStyle, transparentVisual, light]);

  const renderCommunityBanners = useCallback(() => {
    return renderCommunityBannersView({ activeConversation, selfId, selfProfile, t, dateSeparatorThemeStyle });
  }, [activeConversation, selfId, selfProfile, t, dateSeparatorThemeStyle]);

  const chatHeaderThemeStyle = useMemo<CSSProperties>(() => {
    return getChatHeaderVisualStyle(transparentVisual);
  }, [transparentVisual]);

  const profileLiveBackgroundVeilStyle = useMemo<CSSProperties | undefined>(() => {
    if (liveBackgroundPreset === "none") return undefined;
    const topAlpha = Math.max(0.02, Math.min(0.08, 0.06 - liveBackgroundOpacity * 0.015));
    const bottomAlpha = Math.max(0.08, Math.min(0.16, 0.12 - liveBackgroundOpacity * 0.02));
    return {
      background: `linear-gradient(180deg, rgba(7,10,16,${topAlpha}), rgba(7,10,16,${bottomAlpha}))`,
    };
  }, [isDesktop, liveBackgroundOpacity, liveBackgroundPreset]);

  const chatProfileSectionThemeStyle = useMemo<CSSProperties | undefined>(() => {
    return {
      backgroundColor: "var(--app-panel-card-background, #252527)",
      borderColor: "var(--material-border, rgba(255,255,255,0.07))",
      backdropFilter: "none",
      WebkitBackdropFilter: "none",
    };
  }, []);

  const themedModalBackdropClassName =
    liveBackgroundPreset === "none" ? "bg-black/75" : "bg-black/45";

  return {
    mineMessageGradientStyle,
    mineMessageClassName,
    incomingMessageClassName,
    mineReplyPreviewThemeStyle,
    unreadBadgeThemeStyle,
    composerSendButtonStyle,
    composerSendButtonToneClassName,
    uiAccentStyle,
    chatActionPanelThemeStyle,
    composerInputThemeStyle,
    emptyChatPanelThemeStyle,
    dateSeparatorThemeStyle,
    renderCommunityBanners,
    chatHeaderThemeStyle,
    chatProfileSectionThemeStyle,
    themedModalBackdropClassName
  };
}
