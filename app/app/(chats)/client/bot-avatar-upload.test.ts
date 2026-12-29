import { beforeEach, expect, it, vi } from "vitest";
import { sendMessageAction, type SendMessageActionContext } from "./send-message";
function setup(step: string) {
  const file = new File(["avatar"], "avatar.png", { type: "image/png" });
  const act = vi.fn().mockResolvedValue(true), error = vi.fn();
  const context = { sendingMessageInFlightRef: { current: false }, isEclipseConversation: true, eclipseBots: { busy: false, state: { step }, act }, pendingImage: { file }, messageText: "", t: (s: string) => s, setErrorText: error,
    beginMessageSend: vi.fn(), endMessageSend: vi.fn(), setMessageText: vi.fn(), setPendingImage: vi.fn(), setPendingMediaBatch: vi.fn(), setReplyToMessageId: vi.fn(), setStoryReplyTarget: vi.fn() } as unknown as SendMessageActionContext;
  return { context, act, error, file };
}
beforeEach(() => vi.clearAllMocks());
it.each(["avatar", "avatar_edit"])("allows one image at bot step %s", async step => {
  const { context, act, error, file } = setup(step); await sendMessageAction(context);
  expect(act).toHaveBeenCalledWith("avatar", { file }); expect(error).not.toHaveBeenCalled(); expect(context.setPendingImage).toHaveBeenCalledWith(null);
});
it("keeps an attachment until the bot avatar step is selected", async () => {
  const { context, act, error } = setup("settings"); await sendMessageAction(context);
  expect(act).not.toHaveBeenCalled(); expect(error).toHaveBeenCalled(); expect(context.setPendingImage).not.toHaveBeenCalled();
});
it("does not send multiple pictures as one bot avatar", async () => {
  const { context, act, error, file } = setup("avatar_edit"); context.pendingMediaBatch = [{ kind: "image", file }, { kind: "image", file }] as SendMessageActionContext["pendingMediaBatch"];
  await sendMessageAction(context); expect(act).not.toHaveBeenCalled(); expect(error).toHaveBeenCalled();
});
