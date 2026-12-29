import { describe, expect, it, vi } from "vitest";
import { restoreConversationReadingPosition } from "./message-viewport";

function setup(loadingConversation = false) {
  const chat = { key: "channel:empty", link: "empty", initial: true };
  const scrollMessagesToBottom = vi.fn();
  const setShowScrollToBottomButton = vi.fn();
  const positions = new Map([[chat.key, { top: 400 }]]);
  const context = {
    chatScrollRef: { current: chat },
    messagesViewportRef: { current: { querySelector: () => ({}) } },
    selectedLink: "empty", activeConversation: { chatType: "channel" },
    messages: [], loadingConversation,
    userScrolledUpRef: { current: true }, userSentMessageRef: { current: false },
    chatReadingPositionsRef: { current: positions },
    scrollMessagesToBottom, setShowScrollToBottomButton,
  };
  return { context, chat, positions, scrollMessagesToBottom };
}

describe("opening communities with only service banners", () => {
  it("aligns the banners above the composer even without ordinary messages", () => {
    const state = setup();
    restoreConversationReadingPosition(state.context as never);
    expect(state.scrollMessagesToBottom).toHaveBeenCalledWith("auto");
    expect(state.context.userScrolledUpRef.current).toBe(false);
    expect(state.positions.size).toBe(0);
    expect(state.chat.initial).toBe(false);
  });

  it("waits for history instead of discarding a saved reading position during loading", () => {
    const state = setup(true);
    restoreConversationReadingPosition(state.context as never);
    expect(state.scrollMessagesToBottom).not.toHaveBeenCalled();
    expect(state.positions.size).toBe(1);
    expect(state.chat.initial).toBe(true);
  });
});

it("does not restore a saved position during background history loading in an open chat", () => {
  const state = setup();
  state.chat.initial = false;
  const viewport = { scrollTop: 820, querySelector: () => ({}) };
  state.context.messagesViewportRef.current = viewport;
  restoreConversationReadingPosition({
    ...state.context,
    messages: [{ id: "latest" }],
    programmaticScrollRef: { current: false },
    preservingHistoryScrollRef: { current: false },
  } as never);
  expect(viewport.scrollTop).toBe(820);
  expect(state.scrollMessagesToBottom).not.toHaveBeenCalled();
});
