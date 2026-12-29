import { expect, it, vi } from "vitest";
const submit = vi.hoisted(() => vi.fn<(input: unknown) => Promise<void>>(async () => {}));
vi.mock("../secret-chat-actions", () => ({ submitCreateSecretChatAction: submit }));
import { createSecretChatCallbacks, type SecretChatCallbackSources } from "./secretchat-callbacks";
it("passes an explicit skipped codeword instead of reusing the old draft", async () => {
  const sources = { page: {
    t: (value: string) => value,
    secretChatDraft: { secretChatCodeword: "old draft", secretChatSelectedUserIds: new Set(["peer"]), secretChatLifetimeDays: 0, secretChatLifetimeHours: 1, secretChatLifetimeMinutes: 0 },
    conversation: { chats: [] }, account: { selfId: "owner" }, profileNavigation: {}, panels: {}, selection: {},
  } } as unknown as SecretChatCallbackSources;
  const callbacks = createSecretChatCallbacks(sources);
  await callbacks.submitCreateSecretChat({ codeword: "" });
  expect(submit.mock.calls.at(-1)?.[0]).toMatchObject({ secretChatCodeword: "" });
  await callbacks.submitCreateSecretChat({ codeword: "new word" });
  expect(submit.mock.calls.at(-1)?.[0]).toMatchObject({ secretChatCodeword: "new word" });
  await callbacks.submitCreateSecretChat();
  expect(submit.mock.calls.at(-1)?.[0]).toMatchObject({ secretChatCodeword: "old draft" });
});
