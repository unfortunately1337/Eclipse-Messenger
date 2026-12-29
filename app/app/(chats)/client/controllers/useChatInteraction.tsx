"use client";

import { removeFailedConversation } from "@/lib/client/failed-message-store";
import { publishDeletion } from "../deletion-events";

import { type UIEvent, useCallback, useEffect, useRef } from "react";

import { apiRequest } from "@/lib/client/http";
import { showAppToast } from "@/lib/client/app-toast";
import { ECLIPSE_DIALOG_LINK } from "@/lib/eclipse-system";

import { loadMutedChatIds, saveMutedChatIds } from "@/lib/client/realtime/notifications";

import { type ChatSummary, type ChatUiSettings, type ConversationResponse, type DecryptedMessage } from "../../types";
import { DEFAULT_CHAT_UI_SETTINGS } from "../../constants";

import { clearConversationCaches, removeChatFromListCaches, loadReadMarkers, loadPinnedChatLinks, savePinnedChatLinks, saveReadMarkers, saveReadReceipts, loadReadReceipts, getChatUiSettingsKey } from "../chat-cache";
import { animateRestoredElements, scheduleUndoDelete } from "../delete-confirm-store";

import { SCROLL_TO_BOTTOM_BUTTON_THRESHOLD, MAX_PINNED_CHATS } from "../config";

import { handleMessagesScrollAction, removeDirectChatLocallyAction } from "../chat-lifecycle";

import type { ChatElementStateModel } from "./useChatElementState";
import type { ChatPageStateModel } from "./useChatPageState";

export interface ChatInteractionSources {
  elements: {
    conversationRequest: Pick<ChatElementStateModel["conversationRequest"], "chatListTouchStartRef" | "loadOlderMessagesRef" | "messagesScrollRafRef">;
    conversationScroll: Pick<ChatElementStateModel["conversationScroll"], "bottomScrollAnimationRef" | "programmaticScrollRef" | "userScrolledUpRef" | "messagesAtBottomRef" | "isScrollingToBottomRef" | "lastObservedMessagesScrollTopRef">;
    messageDelivery: Pick<ChatElementStateModel["messageDelivery"], "userSentMessageRef">;
    conversationElement: Pick<ChatElementStateModel["conversationElement"], "chatScrollRef" | "chatReadingPositionsRef" | "messagesViewportRef" | "videoViewerRef" | "messageLongPressTimerRef" | "messageLongPressStartRef" | "messageLongPressTriggeredRef">;
    storyAndViewport: Pick<ChatElementStateModel["storyAndViewport"], "showScrollToBottomButton" | "setShowScrollToBottomButton" | "hasMoreMessagesBefore" | "loadingOlderMessages" | "lastCommittedMessagesScrollTopRef" | "setMessagesScrollTop">;

  };
  page: Pick<ChatPageStateModel, "router" | "showChatActionPanel" | "t" | "setErrorText"> & {
    selection: Pick<ChatPageStateModel["selection"], "selectedLinkRef" | "selectedLink" | "setSelectedLink">;
    account: Pick<ChatPageStateModel["account"], "activeUnreadCount" | "setActiveUnreadCount" | "selfProfile" | "selfId">;
    mediaAndChannel: Pick<ChatPageStateModel["mediaAndChannel"], "setVideoViewerPlaying" | "videoViewerDuration" | "setVideoViewerCurrentTime" | "setVideoViewerProgress" | "setVideoViewerMuted" | "videoViewer" | "setVideoViewerDuration" | "setVideoViewerMenuOpen" | "setIsCoarsePointer">;
    composerInteraction: Pick<ChatPageStateModel["composerInteraction"], "chatListLongPressTimerRef" | "chatListLongPressTriggeredRef">;
    messageInteraction: Pick<ChatPageStateModel["messageInteraction"], "readMarkersRef" | "setReadMarkersVersion" | "setUnreadByLink" | "readReceiptsRef" | "setReadReceiptsVersion" | "setReadMessageIds">;
    notificationAndContacts: Pick<ChatPageStateModel["notificationAndContacts"], "setMutedChatLinkSet" | "setPinnedChatLinkSet" | "setChatListHelper">;
    conversation: Pick<ChatPageStateModel["conversation"], "setChats" | "setActiveConversation" | "setMessages">;
    appearance: Pick<ChatPageStateModel["appearance"], "setChatUiSettings" | "chatUiSettings">;

  };
}

export interface ChatInteractionModel {
  handleChatListTouchEnd: () => void;
  interruptMessageAutoScroll: () => void;
  saveChatReadingPosition: (viewport: HTMLDivElement) => void;
  handleMessagesScroll: (event: React.UIEvent<HTMLDivElement>) => void;
  clearMessageLongPress: () => void;
  clearChatListLongPress: () => void;
  toggleChatMutedState: (link: string) => void;
  toggleChatPinnedState: (link: string) => void;
  removeDirectChatLocally: (link: string) => void;
  deleteDirectChat: (link: string, mode?: "mine" | "everyone") => Promise<void>;
  setReadMarker: (link: string, isoTime: string) => void;
  setReadReceiptMarker: (link: string, isoTime: string | null) => void;
}

/** Owns this stage of the chat lifecycle; cleanup and hook order match the page. */
export function useChatInteraction(sources: ChatInteractionSources): ChatInteractionModel {
  const { chatListTouchStartRef, loadOlderMessagesRef, messagesScrollRafRef } = sources.elements.conversationRequest;
  const { bottomScrollAnimationRef, programmaticScrollRef, userScrolledUpRef, messagesAtBottomRef, isScrollingToBottomRef, lastObservedMessagesScrollTopRef } = sources.elements.conversationScroll;
  const { userSentMessageRef } = sources.elements.messageDelivery;
  const { chatScrollRef, chatReadingPositionsRef, messagesViewportRef, videoViewerRef, messageLongPressTimerRef, messageLongPressStartRef, messageLongPressTriggeredRef } = sources.elements.conversationElement;
  const { showScrollToBottomButton, setShowScrollToBottomButton, hasMoreMessagesBefore, loadingOlderMessages, lastCommittedMessagesScrollTopRef, setMessagesScrollTop } = sources.elements.storyAndViewport;
  const { router, showChatActionPanel, t, setErrorText } = sources.page;
  const { selectedLinkRef, selectedLink, setSelectedLink } = sources.page.selection;
  const { activeUnreadCount, setActiveUnreadCount, selfProfile, selfId } = sources.page.account;
  const { setVideoViewerPlaying, videoViewerDuration, setVideoViewerCurrentTime, setVideoViewerProgress, setVideoViewerMuted, videoViewer, setVideoViewerDuration, setVideoViewerMenuOpen, setIsCoarsePointer } = sources.page.mediaAndChannel;
  const { chatListLongPressTimerRef, chatListLongPressTriggeredRef } = sources.page.composerInteraction;
  const { readMarkersRef, setReadMarkersVersion, setUnreadByLink, readReceiptsRef, setReadReceiptsVersion, setReadMessageIds } = sources.page.messageInteraction;
  const { setMutedChatLinkSet, setPinnedChatLinkSet, setChatListHelper } = sources.page.notificationAndContacts;
  const { setChats, setActiveConversation, setMessages } = sources.page.conversation;
  const { setChatUiSettings, chatUiSettings } = sources.page.appearance;

  const handleChatListTouchEnd = useCallback(() => {
    chatListTouchStartRef.current = null;
  }, []);

  const interruptMessageAutoScroll = useCallback(() => {
    bottomScrollAnimationRef.current?.cancel();
    bottomScrollAnimationRef.current = null;
    programmaticScrollRef.current = false;
    userScrolledUpRef.current = true;
    messagesAtBottomRef.current = false;
    isScrollingToBottomRef.current = false;
    userSentMessageRef.current = false;
    if (chatScrollRef.current) chatScrollRef.current.initial = false;
  }, []);

  const readingRow = useRef<WeakRef<HTMLElement> | null>(null);
  const saveChatReadingPosition = useCallback((viewport: HTMLDivElement) => {
    const chat = chatScrollRef.current;
    if (!chat || chat.initial || chat.link !== selectedLinkRef.current) return;
    const viewportTop = viewport.getBoundingClientRect().top;
    // Positioned rows are consecutive siblings. Reuse the anchor while it is mounted.
    const previous = readingRow.current?.deref();
    let row = previous ?? null;
    if (!row || !viewport.contains(row)) row = viewport.querySelector<HTMLElement>("[data-message-position]");
    if (!row) return;
    let rect = row.getBoundingClientRect();
    while (rect.top > viewportTop + 1 && row.previousElementSibling?.hasAttribute("data-message-position")) {
      row = row.previousElementSibling as HTMLElement;
      rect = row.getBoundingClientRect();
    }
    while (rect.bottom <= viewportTop + 1 && row.nextElementSibling?.hasAttribute("data-message-position")) {
      row = row.nextElementSibling as HTMLElement;
      rect = row.getBoundingClientRect();
    }
    if (previous !== row && typeof WeakRef !== "undefined") readingRow.current = new WeakRef(row);
    if (rect.bottom <= viewportTop + 1) return;
    if (!row?.dataset.messageId || !row.dataset.messageDate) return;
    const positions = chatReadingPositionsRef.current;
    positions.delete(chat.key);
    positions.set(chat.key, {
      messageId: row.dataset.messageId,
      createdAt: row.dataset.messageDate,
      offset: rect.top - viewportTop,
      top: viewport.scrollTop,
    });
    if (positions.size > 80) {
      const oldest = positions.keys().next().value;
      if (oldest) positions.delete(oldest);
    }
  }, []);

  const handleMessagesScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    return handleMessagesScrollAction({ lastObservedMessagesScrollTopRef, chatScrollRef, selectedLinkRef, programmaticScrollRef, userScrolledUpRef, chatReadingPositionsRef, isScrollingToBottomRef, messagesAtBottomRef, bottomScrollAnimationRef, activeUnreadCount, setActiveUnreadCount, showScrollToBottomButton, setShowScrollToBottomButton, hasMoreMessagesBefore, loadingOlderMessages, loadOlderMessagesRef, messagesScrollRafRef, messagesViewportRef, saveChatReadingPosition, lastCommittedMessagesScrollTopRef, setMessagesScrollTop }, event);
  }, [
    activeUnreadCount,
    showScrollToBottomButton,
    SCROLL_TO_BOTTOM_BUTTON_THRESHOLD,
    hasMoreMessagesBefore,
    loadingOlderMessages,
    saveChatReadingPosition,
  ]);

  const toggleVideoViewerPlay = useCallback(async () => {
    const video = videoViewerRef.current;
    if (!video) return;
    try {
      if (video.paused) {
        await video.play();
        setVideoViewerPlaying(true);
      } else {
        video.pause();
        setVideoViewerPlaying(false);
      }
    } catch {
      // ignore
    }
  }, []);

  const seekVideoViewer = useCallback((deltaSeconds: number) => {
    const video = videoViewerRef.current;
    if (!video) return;
    const next = Math.max(0, Math.min(video.duration || 0, video.currentTime + deltaSeconds));
    video.currentTime = next;
  }, []);

  const seekVideoViewerToPercent = useCallback((nextProgress: number) => {
    const video = videoViewerRef.current;
    if (!video) return;
    const duration = Number.isFinite(video.duration) ? video.duration : videoViewerDuration;
    if (!duration || duration <= 0) return;
    const nextTime = Math.max(0, Math.min(duration, (nextProgress / 100) * duration));
    video.currentTime = nextTime;
    setVideoViewerCurrentTime(nextTime);
    setVideoViewerProgress(Math.min(100, Math.max(0, nextProgress)));
  }, [videoViewerDuration]);

  const toggleVideoViewerMuted = useCallback(() => {
    const video = videoViewerRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setVideoViewerMuted(nextMuted);
  }, []);

  const requestVideoViewerFullscreen = useCallback(() => {
    const video = videoViewerRef.current;
    const container = video?.parentElement;
    const target = container ?? video;
    if (!target || typeof target.requestFullscreen !== "function") return;
    void target.requestFullscreen().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!videoViewer) return;
    const video = videoViewerRef.current;
    if (!video) return;
    setVideoViewerProgress(0);
    setVideoViewerDuration(0);
    setVideoViewerCurrentTime(0);
    setVideoViewerMenuOpen(false);
    const raf = requestAnimationFrame(() => {
      void video.play().then(() => setVideoViewerPlaying(true)).catch(() => undefined);
    });
    return () => cancelAnimationFrame(raf);
  }, [videoViewer]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(pointer: coarse)");
    const update = () => setIsCoarsePointer(media.matches);
    update();
    if (media.addEventListener) {
      media.addEventListener("change", update);
      return () => media.removeEventListener("change", update);
    }
    media.addListener(update);
    return () => media.removeListener(update);
  }, []);

  useEffect(() => {
    if (selfProfile?.link) {
      router.prefetch(`/app/${encodeURIComponent(selfProfile.link)}`);
    }
  }, [router, selfProfile?.link]);

  const clearMessageLongPress = useCallback(() => {
    if (messageLongPressTimerRef.current) {
      window.clearTimeout(messageLongPressTimerRef.current);
      messageLongPressTimerRef.current = null;
    }
    messageLongPressStartRef.current = null;
    messageLongPressTriggeredRef.current = false;
  }, []);

  const clearChatListLongPress = useCallback(() => {
    if (chatListLongPressTimerRef.current) {
      window.clearTimeout(chatListLongPressTimerRef.current);
      chatListLongPressTimerRef.current = null;
    }
    chatListLongPressTriggeredRef.current = false;
  }, []);

  useEffect(() => {
    if (!selfId) return;
    readMarkersRef.current = loadReadMarkers(selfId);
    setReadMarkersVersion((prev) => prev + 1);
  }, [selfId]);

  useEffect(() => {
    if (!selfId) return;
    setMutedChatLinkSet(loadMutedChatIds(selfId));
  }, [selfId]);

  useEffect(() => {
    if (!selfId) return;
    setPinnedChatLinkSet(loadPinnedChatLinks(selfId));
  }, [selfId]);

  const toggleChatMutedState = useCallback((link: string) => {
    if (!link) return;
    setMutedChatLinkSet((prev) => {
      const next = new Set(prev);
      if (next.has(link)) {
        next.delete(link);
      } else {
        next.add(link);
      }
      if (selfId) {
        saveMutedChatIds(selfId, next);
      }
      return next;
    });
  }, [selfId]);

  const toggleChatPinnedState = useCallback((link: string) => {
    if (!link) return;
    setPinnedChatLinkSet((prev) => {
      if (!prev.has(link) && prev.size >= MAX_PINNED_CHATS) {
        showChatActionPanel({ icon: "error", message: t("Можно закрепить только {0} чата", { 0: MAX_PINNED_CHATS }) }, 3000);
        return prev;
      }
      const next = new Set(prev);
      if (next.has(link)) {
        next.delete(link);
      } else {
        next.add(link);
      }
      if (selfId) {
        savePinnedChatLinks(selfId, next);
      }
      return next;
    });
  }, [selfId, showChatActionPanel, t]);

  const removeDirectChatLocally = useCallback((link: string) => {
    return removeDirectChatLocallyAction({ setChats, setUnreadByLink, setMutedChatLinkSet, selfId, setPinnedChatLinkSet, setChatListHelper, readMarkersRef, setReadMarkersVersion, readReceiptsRef, setReadReceiptsVersion, selectedLink, setSelectedLink, setActiveConversation, setMessages, setReadMessageIds }, link);
  }, [selectedLink, selfId]);

  const deleteDirectChat = useCallback(async (link: string, mode: "mine" | "everyone" = "everyone") => {
    if (!link) return;
    const chatType: "direct" | "eclipse" = link === ECLIPSE_DIALOG_LINK ? "eclipse" : "direct";
    let removedChat: ChatSummary | null = null;
    let removedIndex = -1;
    let removedUnread: number | undefined;
    let hadUnread = false;
    let savedConversation: ConversationResponse | null = null;
    let savedMessages: DecryptedMessage[] = [];
    let savedReadIds = new Set<string>();
    const wasSelected = selectedLinkRef.current === link;

    setChats((prev) => {
      const index = prev.findIndex((chat) => (chat.chatType ?? "direct") === chatType && chat.link === link);
      if (index === -1) return prev;
      removedIndex = index;
      removedChat = prev[index];
      return prev.filter((_, i) => i !== index);
    });
    setUnreadByLink((prev) => {
      if (!(link in prev)) return prev;
      hadUnread = true;
      removedUnread = prev[link];
      const next = { ...prev };
      delete next[link];
      return next;
    });
    setChatListHelper((current) => (current?.chatType === chatType && current.link === link ? null : current));
    if (wasSelected) {
      setActiveConversation((prev) => {
        savedConversation = prev;
        return null;
      });
      setMessages((prev) => {
        savedMessages = prev;
        return [];
      });
      setReadMessageIds((prev) => {
        savedReadIds = prev;
        return new Set();
      });
      setSelectedLink(null);
    }

    const restore = () => {
      const snapshot = removedChat;
      if (snapshot) {
        setChats((prev) => {
          if (prev.some((chat) => chat.chatType === chatType && chat.link === link)) return prev;
          const next = [...prev];
          const insertAt = removedIndex >= 0 ? Math.min(removedIndex, next.length) : 0;
          next.splice(insertAt, 0, snapshot);
          return next;
        });
      }
      if (hadUnread && removedUnread !== undefined) {
        setUnreadByLink((prev) => (link in prev ? prev : { ...prev, [link]: removedUnread! }));
      }
      if (wasSelected && !selectedLinkRef.current) {
        setSelectedLink(link);
        if (savedConversation) setActiveConversation(savedConversation);
        if (savedMessages.length > 0) setMessages(savedMessages);
        if (savedReadIds.size > 0) setReadMessageIds(savedReadIds);
      }
      const key = `${chatType}:${link}`;
      const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(key) : key.replace(/"/g, '\\"');
      animateRestoredElements([`[data-chat-row-key="${escaped}"]`]);
    };

    scheduleUndoDelete({
      key: `chat:${chatType}:${link}`,
      title: t("Чат удалён"),
      durationMs: 5000,
      onUndo: restore,
      onCommit: async () => {
        try {
          const query =
            chatType === "eclipse"
              ? "chatType=eclipse&scope=chat"
              : `chatType=direct&scope=chat&mode=${mode}`;
          await apiRequest(`/api/chats/${encodeURIComponent(link)}?${query}`, {
            method: "DELETE", keepalive: true,
          });
          if (selfId) await removeFailedConversation(selfId, chatType + ":" + link);
          publishDeletion(selfId, { type: chatType, link, ids: null });
          if (chatType === "eclipse") {
            clearConversationCaches(selfId ?? null, link, "eclipse");
            removeChatFromListCaches(selfId ?? null, link, "eclipse");
          } else {
            removeDirectChatLocallyAction(
              {
                setChats,
                setUnreadByLink,
                setMutedChatLinkSet,
                selfId,
                setPinnedChatLinkSet,
                setChatListHelper,
                readMarkersRef,
                setReadMarkersVersion,
                readReceiptsRef,
                setReadReceiptsVersion,
                selectedLink: selectedLinkRef.current,
                setSelectedLink,
                setActiveConversation,
                setMessages,
                setReadMessageIds,
              },
              link,
            );
          }
        } catch (error) {
          restore();
          const message = error instanceof Error ? error.message : t("Не удалось удалить чат");
          setErrorText(message);
          showAppToast({ type: "error", title: message });
        }
      },
    });
  }, [selfId, setErrorText, t]);

  const setReadMarker = useCallback((link: string, isoTime: string) => {
    if (!link || !isoTime) return;
    const next = { ...readMarkersRef.current, [link]: isoTime };
    readMarkersRef.current = next;
    if (selfId) {
      saveReadMarkers(selfId, next);
    }
    setReadMarkersVersion((prev) => prev + 1);
  }, [selfId]);

  useEffect(() => {
    if (!selfId) return;
    readReceiptsRef.current = loadReadReceipts(selfId);
    setReadReceiptsVersion((prev) => prev + 1);
  }, [selfId]);

  const setReadReceiptMarker = useCallback((link: string, isoTime: string | null) => {
    if (!link) return;
    const prev = readReceiptsRef.current[link];
    if (isoTime === null ? !prev : !Number.isFinite(Date.parse(isoTime)) || (prev && Date.parse(prev) >= Date.parse(isoTime))) {
      return;
    }
    const next = { ...readReceiptsRef.current };
    if (isoTime === null) delete next[link];
    else next[link] = isoTime;
    readReceiptsRef.current = next;
    if (selfId) {
      saveReadReceipts(selfId, next);
    }
    setReadReceiptsVersion((prevVersion) => prevVersion + 1);
  }, [selfId]);

  useEffect(() => {
    if (!selfId || typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(getChatUiSettingsKey(selfId));
      if (!raw) {
        setChatUiSettings(DEFAULT_CHAT_UI_SETTINGS);
        return;
      }
      const parsed = JSON.parse(raw) as Partial<ChatUiSettings>;
      setChatUiSettings({
        animateMessages:
          typeof parsed.animateMessages === "boolean"
            ? parsed.animateMessages
            : DEFAULT_CHAT_UI_SETTINGS.animateMessages,
        sendOnEnter:
          typeof parsed.sendOnEnter === "boolean"
            ? parsed.sendOnEnter
            : DEFAULT_CHAT_UI_SETTINGS.sendOnEnter,
        autoFollowLatest:
          typeof parsed.autoFollowLatest === "boolean"
            ? parsed.autoFollowLatest
            : DEFAULT_CHAT_UI_SETTINGS.autoFollowLatest,
      });
    } catch {
      setChatUiSettings(DEFAULT_CHAT_UI_SETTINGS);
    }
  }, [selfId]);

  useEffect(() => {
    if (!selfId || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(getChatUiSettingsKey(selfId), JSON.stringify(chatUiSettings));
    } catch {
      // ignore storage failures
    }
  }, [chatUiSettings, selfId]);

  return {
    handleChatListTouchEnd,
    interruptMessageAutoScroll,
    saveChatReadingPosition,
    handleMessagesScroll,
    clearMessageLongPress,
    clearChatListLongPress,
    toggleChatMutedState,
    toggleChatPinnedState,
    removeDirectChatLocally,
    deleteDirectChat,
    setReadMarker,
    setReadReceiptMarker
  };
}
