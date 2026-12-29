import { beforeEach, expect, it, vi } from "vitest";
import type { DecryptedMessage } from "../types";
import type { OpenConversationActionContext } from "./open-conversation";
import type { ResetConversationViewportContext } from "./attachment-actions";
import { loadChatPageAction, type LoadChatPageActionContext } from "./chat-bootstrap";
const fake = vi.hoisted(() => ({ api: vi.fn(), failures: [] as DecryptedMessage[] }));
vi.mock("@/lib/client/http", () => ({ apiRequest: fake.api }));
vi.mock("@/lib/client/failed-message-store", () => ({ peekFailedMessages: () => fake.failures, readFailedMessages: () => new Promise(() => {}) }));
vi.mock("./chat-cache", () => ({ readConversationMemoryCache: () => null, loadConversationSessionCache: () => null, loadConversationPersistentCache: () => null, normalizeConversationCacheSnapshot: (value: unknown) => value, buildConversationCacheKey: (link: string, type: string) => type + ":" + link }));
import { openConversationAction } from "./open-conversation";
import { resetConversationViewport } from "./attachment-actions";
beforeEach(() => {
  fake.failures = [];
  fake.api.mockReset().mockReturnValue(new Promise(() => {}));
});

function makeOpenContext() {
  return {
    chats: [],
    selectedSearchTargetRef: { current: null },
    openConversationInFlightRef: { current: new Map() },
    conversationRequestSeqRef: { current: 0 },
    conversationFetchRef: { current: null },
    selectedLinkRef: { current: "previous" },
    activeConversationRef: { current: null },
    currentUserIdRef: { current: "self" },
    selfId: "self",
    setActiveConversation: vi.fn(),
    setMessages: vi.fn(),
    setHasMoreMessagesBefore: vi.fn(),
    setDecryptingConversation: vi.fn(),
    setInspectedDetailsEntity: vi.fn(),
    setLoadingConversation: vi.fn(),
    sanitizeMessages: (value: DecryptedMessage[]) => value,
    unreadByLink: {},
    setErrorText: vi.fn(),
    isDesktop: true,
  } as unknown as OpenConversationActionContext;
}

it("shows known failed messages before the conversation request or IndexedDB read finishes", () => {
  fake.failures = [{ id: "failed", senderId: "self", text: "retry me", createdAt: "2026-11-11T09:41:00Z", sendFailure: { kind: "rate_limit", retryAt: 0 } }];
  const context = makeOpenContext();
  void openConversationAction(context, "peer", { chatType: "direct" });
  expect(context.setMessages).toHaveBeenCalledWith(fake.failures);
  expect(fake.api).toHaveBeenCalledOnce();
});

it("keeps a duplicate open request and aborts it when opening another chat on mobile", async () => {
  const context = { ...makeOpenContext(), isDesktop: false };
  fake.api.mockImplementation((_url, { signal }: { signal: AbortSignal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  }));

  const first = openConversationAction(context, "peer", { chatType: "direct" });
  const firstSignal: AbortSignal = fake.api.mock.calls[0][1].signal;
  await openConversationAction(context, "peer", { chatType: "direct" });
  expect(fake.api).toHaveBeenCalledOnce();
  expect(firstSignal.aborted).toBe(false);

  const next = openConversationAction(context, "next", { chatType: "direct" });
  const nextSignal: AbortSignal = fake.api.mock.calls[1][1].signal;
  vi.mocked(context.setErrorText).mockClear();
  await first;
  expect(firstSignal.aborted).toBe(true);
  expect(nextSignal.aborted).toBe(false);
  expect(context.setLoadingConversation).toHaveBeenLastCalledWith(true);
  expect(context.setErrorText).not.toHaveBeenCalled();

  context.conversationFetchRef.current?.abort();
  await next;
});

it("reports history request failures to realtime recovery while keeping the open chat visible", async () => {
  const context = makeOpenContext();
  context.selectedLinkRef.current = "peer";
  const failure = new Error("history unavailable");
  fake.api.mockRejectedValueOnce(failure);
  await expect(openConversationAction(context, "peer", { chatType: "direct", force: true, requireSuccess: true }))
    .rejects.toBe(failure);
  expect(context.setMessages).not.toHaveBeenCalled();
  expect(context.setLoadingConversation).toHaveBeenLastCalledWith(false);
});

it("lets realtime recovery await the in-flight chat list and observe its failure", async () => {
  const context: LoadChatPageActionContext = {
    loadingMoreChatsRef: { current: false },
    setLoadingMoreChats: vi.fn(),
    chatsRef: { current: [] },
    setLoadingChats: vi.fn(),
    isDesktop: false,
    inflightChatListRequestsRef: { current: new Map() },
    setReadReceiptMarker: vi.fn(),
    setChats: vi.fn(),
    setUnreadByLink: vi.fn(),
    setHasMoreChats: vi.fn(),
    setChatsCursor: vi.fn(),
    prewarmSharedKeysForChatPreviews: async () => {},
    selectedLink: null,
    setStoryReplyTarget: vi.fn(),
    setErrorText: vi.fn(),
    t: source => source,
    setChatListResolvedOnce: vi.fn(),
  };
  let rejectRequest!: (error: unknown) => void;
  fake.api.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectRequest = reject; }));
  const initial = loadChatPageAction(context, null, "replace");
  const recovery = loadChatPageAction(context, null, "replace", true);
  expect(fake.api).toHaveBeenCalledOnce();
  expect(context.setLoadingChats).toHaveBeenCalledExactlyOnceWith(true);

  const failure = new Error("chat list unavailable");
  rejectRequest(failure);
  await expect(recovery).rejects.toBe(failure);
  await expect(initial).resolves.toBeUndefined();
  expect(context.setErrorText).toHaveBeenCalledExactlyOnceWith(failure.message);
  expect(context.setLoadingChats).toHaveBeenLastCalledWith(false);
  expect(context.inflightChatListRequestsRef.current.size).toBe(0);
});

it("does not consume direct chat links until the account is ready", () => {
  const context = {
    selectedLink: "friend", requestedChatType: "direct", selfId: null,
    selectedSearchTargetRef: { current: null }, lastHandledSelectedLinkRef: { current: null },
    openConversationRef: { current: vi.fn() },
  } as unknown as ResetConversationViewportContext;
  resetConversationViewport(context);
  expect(context.lastHandledSelectedLinkRef.current).toBeNull();
  expect(context.openConversationRef.current).not.toHaveBeenCalled();
});

it("keeps the desktop details panel open when switching conversations", () => {
  const closePanel = vi.fn();
  const context = { selectedLink: "next", bottomScrollAnimationRef: { current: null }, isScrollingToBottomRef: { current: false }, programmaticScrollRef: { current: false }, lastHandledSelectedLinkRef: { current: "old" }, chatScrollRef: { current: null }, selectedSearchTargetRef: { current: null }, selectedChat: { chatType: "direct" }, selfId: "self", currentUserIdRef: { current: "self" }, chatReadingPositionsRef: { current: new Map() }, setProfileData: vi.fn(), setContactEditorTarget: vi.fn(), setDesktopDetailsPanelOpen: closePanel, setInspectedDetailsEntity: vi.fn(), detailsTargetRef: { current: { kind: "direct", link: "old" } }, userScrolledUpRef: { current: false }, userSentMessageRef: { current: false }, lastObservedMessagesScrollTopRef: { current: 0 }, lastCommittedMessagesScrollTopRef: { current: 0 }, setMessagesScrollTop: vi.fn(), messagesAtBottomRef: { current: true }, preservingHistoryScrollRef: { current: false }, prependScrollSnapshotRef: { current: null }, setShowScrollToBottomButton: vi.fn(), setMessageHelperId: vi.fn(), setStickerPickerOpen: vi.fn(), setAttachmentMenuOpen: vi.fn(), setActiveConversation: vi.fn(), setMessages: vi.fn(), setDecryptingConversation: vi.fn(), openConversationRef: { current: vi.fn() } } as unknown as ResetConversationViewportContext;
  resetConversationViewport(context);
  expect(closePanel).not.toHaveBeenCalled();
  expect(context.setInspectedDetailsEntity).toHaveBeenCalledWith(null);
  expect(context.detailsTargetRef.current).toEqual({ kind: "direct", link: "next" });
  expect(context.openConversationRef.current).toHaveBeenCalledWith("next", { chatType: "direct", revalidate: true });
});
