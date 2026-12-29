import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AnimateDeleteMessageActionContext } from "./recording-actions";
import type { ConversationChatType, DecryptedMessage } from "../types";
import type { MessageDeletionShift } from "./message-deletion-layout";
const fake = vi.hoisted(() => ({ start: vi.fn(() => 420), cancel: vi.fn(), api: vi.fn(() => Promise.resolve({})), toast: vi.fn(), dismiss: vi.fn() }));
vi.mock("@/lib/client/message-dissolve", () => ({ startMessageDissolve: fake.start, cancelMessageDissolve: fake.cancel, finishMessageDissolve: vi.fn() }));
vi.mock("@/lib/client/http", () => ({ apiRequest: fake.api }));
vi.mock("@/lib/client/app-toast", () => ({ showAppToast: fake.toast, dismissAppToast: fake.dismiss }));
import { animateDeleteMessageAction, finalizePendingSelectionDeleteAction } from "./recording-actions";
import { deleteMessageAction, deleteSelectedMessagesAction, type DeleteMessageActionContext, type DeleteSelectedMessagesActionContext } from "./message-actions";
import { cancelPendingUndoDeleteForTest } from "./delete-confirm-store";

const messages: DecryptedMessage[] = Array.from({ length: 4 }, (_, index) => ({ id: `server-${index}`, senderId: "self", text: "text", createdAt: new Date(index * 1000).toISOString() }));
beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { callback(0); return 1; }); });
afterEach(() => { cancelPendingUndoDeleteForTest(); vi.useRealTimers(); vi.unstubAllGlobals(); });
function setup() {
  let visible = [...messages], removing = new Set<string>(), shift: MessageDeletionShift | null = null;
  const timers: Record<string, NodeJS.Timeout> = {};
  const context = {
    markMessageDeletedTombstone: vi.fn(), syncConversationCacheMessages: vi.fn(), selectedLinkRef: { current: "peer" }, activeConversationRef: { current: { chatType: "direct" } },
    messages, messageOffsets: { offsets: [0, 50, 120, 160], totalHeight: 220 }, messageSizes: [50, 70, 40, 60], messageHeightsRef: { current: {} },
    deleteAnimationTimersRef: { current: timers }, sanitizeMessages: (value: DecryptedMessage[]) => value, updateLastMessagePreviewAfterDelete: vi.fn(),
    setMessages: (value: React.SetStateAction<DecryptedMessage[]>) => { visible = typeof value === "function" ? value(visible) : value; },
    setRemovingMessageIds: (value: React.SetStateAction<Set<string>>) => { removing = typeof value === "function" ? value(removing) : value; },
    setDeletingShift: (value: React.SetStateAction<MessageDeletionShift | null>) => { shift = typeof value === "function" ? value(shift) : value; },
  } as unknown as AnimateDeleteMessageActionContext;
  return { context, timers, visible: () => visible, removing: () => removing, shift: () => shift };
}
it("animates selected rows together and removes them in one history update after the dust finishes", () => {
  const state = setup();
  animateDeleteMessageAction(state.context, ["server-0", "server-2"], "peer");
  expect(fake.start.mock.calls).toEqual([["server-0"], ["server-2"]]);
  expect(state.context.markMessageDeletedTombstone).toHaveBeenCalledOnce();
  expect(state.context.markMessageDeletedTombstone).toHaveBeenCalledWith(["server-0", "server-2"]);
  expect(state.visible()).toHaveLength(4);
  expect([...state.removing()]).toEqual(["server-0", "server-2"]);
  expect(state.shift()?.rows).toEqual([{ id: "server-0", index: 0, height: 50 }, { id: "server-2", index: 2, height: 40 }]);
  vi.advanceTimersByTime(419); expect(state.visible()).toHaveLength(4);
  vi.advanceTimersByTime(1); expect(state.visible().map(message => message.id)).toEqual(["server-1", "server-3"]);
  expect(state.context.updateLastMessagePreviewAfterDelete).toHaveBeenCalledOnce();
  expect(state.shift()).toBeNull(); expect(state.removing().size).toBe(0);
});
it("does not delete a restored failed row when other members of its batch finish animating", () => {
  const state = setup(); animateDeleteMessageAction(state.context, ["server-0", "server-2"], "peer");
  delete state.timers["server-0"]; // A rejected DELETE cancels only this row's membership.
  vi.advanceTimersByTime(420);
  expect(state.visible().map(message => message.id)).toEqual(["server-0", "server-1", "server-3"]);
});
it("starts the shared effect and waits 5s with an undo toast before committing bulk deletion", async () => {
  const state = setup(), finalize = vi.fn().mockResolvedValue(undefined), undo = vi.fn();
  const pendingRef: DeleteSelectedMessagesActionContext["pendingSelectionDeleteRef"] = { current: null };
  const context = {
    activeChat: { link: "peer", chatType: "direct" }, selectedMessages: [messages[0], messages[2]], selectionDeleting: false,
    setMessageHelperId: vi.fn(), setSelectionDeleteDialogOpen: vi.fn(), pendingSelectionDeleteRef: pendingRef, finalizePendingSelectionDelete: finalize,
    undoPendingSelectionDelete: undo, messages, locallyHiddenMessageIds: new Set(), sanitizeMessages: state.context.sanitizeMessages, setMessages: state.context.setMessages,
    syncConversationCacheMessages: state.context.syncConversationCacheMessages, updateLastMessagePreviewAfterDelete: vi.fn(), clearSelectionMode: vi.fn(),
    animateDeleteMessages: (ids: string[], link: string, type: ConversationChatType) => animateDeleteMessageAction(state.context, ids, link, type),
    t: (text: string) => text,
  } as unknown as DeleteSelectedMessagesActionContext;
  await deleteSelectedMessagesAction(context, "mine");
  expect(pendingRef.current?.mode).toBe("mine");
  expect(fake.start).toHaveBeenCalledTimes(2);
  expect(state.visible()).toHaveLength(4);
  expect(finalize).not.toHaveBeenCalled();
  expect(fake.toast).toHaveBeenCalledWith(expect.objectContaining({ icon: "trash", title: "Сообщения удалены", countdownMs: 5000 }));
  vi.advanceTimersByTime(420); expect(state.visible()).toHaveLength(2);
  expect(finalize).not.toHaveBeenCalled();
  vi.advanceTimersByTime(4580);
  expect(finalize).toHaveBeenCalledOnce();
});
it("cancels bulk deletion and calls undo without finalizing when Undo is clicked within 5s", async () => {
  const state = setup(), finalize = vi.fn().mockResolvedValue(undefined), undo = vi.fn();
  const context = {
    activeChat: { link: "peer", chatType: "direct" }, selectedMessages: [messages[0]], selectionDeleting: false,
    setMessageHelperId: vi.fn(), setSelectionDeleteDialogOpen: vi.fn(), pendingSelectionDeleteRef: { current: null }, finalizePendingSelectionDelete: finalize,
    undoPendingSelectionDelete: undo, messages, locallyHiddenMessageIds: new Set(), sanitizeMessages: state.context.sanitizeMessages, setMessages: state.context.setMessages,
    syncConversationCacheMessages: state.context.syncConversationCacheMessages, updateLastMessagePreviewAfterDelete: vi.fn(), clearSelectionMode: vi.fn(),
    animateDeleteMessages: (ids: string[], link: string, type: ConversationChatType) => animateDeleteMessageAction(state.context, ids, link, type),
    t: (text: string) => text,
  } as unknown as DeleteSelectedMessagesActionContext;
  await deleteSelectedMessagesAction(context, "everyone");
  const toastPayload = fake.toast.mock.calls[0][0] as { title: string; actions: Array<{ label: string; onClick: () => void }> };
  expect(toastPayload.title).toBe("Сообщение удалено");
  vi.advanceTimersByTime(1500);
  toastPayload.actions[0].onClick();
  expect(undo).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(5000);
  expect(finalize).not.toHaveBeenCalled();
});
it("defers single message DELETE for 5s with mode and restores on undo", async () => {
  const state = setup();
  const context = {
    activeChat: { link: "peer", chatType: "direct" },
    removingMessageIds: new Set<string>(),
    setErrorText: vi.fn(),
    setMessageHelperId: vi.fn(),
    messages,
    animateDeleteMessage: (id: string, link: string, type?: ConversationChatType) => animateDeleteMessageAction(state.context, id, link, type),
    clearMessageDeletedTombstone: vi.fn(),
    deleteAnimationTimersRef: state.context.deleteAnimationTimersRef,
    setRemovingMessageIds: state.context.setRemovingMessageIds,
    setDeletingShift: state.context.setDeletingShift,
    syncConversationCacheMessages: state.context.syncConversationCacheMessages,
    updateLastMessagePreviewAfterDelete: state.context.updateLastMessagePreviewAfterDelete,
    selectedLinkRef: state.context.selectedLinkRef,
    activeConversationRef: state.context.activeConversationRef,
    setMessages: state.context.setMessages,
    t: (text: string) => text,
  } as unknown as DeleteMessageActionContext;
  await deleteMessageAction(context, "server-1", "mine");
  expect(fake.api).not.toHaveBeenCalled();
  vi.advanceTimersByTime(420);
  expect(state.visible().map(m => m.id)).toEqual(["server-0", "server-2", "server-3"]);
  const toastPayload = fake.toast.mock.calls[0][0] as { actions: Array<{ onClick: () => void }> };
  toastPayload.actions[0].onClick();
  expect(state.visible().map(m => m.id)).toEqual(["server-0", "server-1", "server-2", "server-3"]);
  vi.advanceTimersByTime(5000);
  expect(fake.api).not.toHaveBeenCalled();

  await deleteMessageAction(context, "server-1", "mine");
  vi.advanceTimersByTime(5000);
  expect(fake.api).toHaveBeenCalledWith("/api/chats/peer?chatType=direct", {
    method: "DELETE",
    keepalive: true,
    body: JSON.stringify({ messageId: "server-1", mode: "mine" }),
  });
});
it("does not send local failed drafts to the server's bulk deletion path", async () => {
  const pending = { messageIds: ["local-uuid"], link: "peer", chatType: "direct" as const, previousMessages: [{ ...messages[0], id: "local-uuid", sendFailure: { kind: "rate_limit" as const, retryAt: 0 } }], previousHiddenMessageIds: [], mode: "everyone" as const };
  await finalizePendingSelectionDeleteAction({ pendingSelectionDeleteRef: { current: pending }, setSelectionDeleting: vi.fn(), rollbackPendingSelectionDelete: vi.fn(), setErrorText: vi.fn(), t: text => text });
  expect(fake.api).not.toHaveBeenCalled();
});
