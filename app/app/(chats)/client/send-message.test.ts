import { beforeAll, beforeEach, afterEach, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { createE2EIdentity, setActiveE2EUserId, storeE2EKeyPairToKeyring } from "@/lib/client/e2e";
import { observePeerKey, readPeerTrust } from "@/lib/client/peer-key-trust";
import { bindSecretDeviceKey, createSecretDeviceKey } from "@/lib/client/secret-device-keys";
import type { DecryptedMessage } from "../types";
import type { SendPreparedMessageActionContext } from "./send-message";
import { ApiRequestError } from "@/lib/client/api-error";
import { clearMessageCooldowns } from "@/lib/client/message-send-limit";
import * as callPlayback from "@/lib/client/call-playback";
import * as sendBookkeeping from "@/lib/client/e2ee-v3-runtime";
import { serializeVideoContent, serializeVoiceContent } from "../chat-message-transport";
const fake = vi.hoisted(() => ({ api: vi.fn(), save: vi.fn(), remove: vi.fn(), outgoing: new Map<string, DecryptedMessage>() }));
vi.mock("@/lib/client/http", () => ({ apiRequest: fake.api }));
vi.mock("@/lib/client/failed-message-store", () => ({
  peekOutgoingMessage: (id: string) => fake.outgoing.get(id),
  rememberOutgoingMessage: (message: DecryptedMessage) => fake.outgoing.set(message.id, message),
  forgetOutgoingMessage: (id: string) => fake.outgoing.delete(id),
  removeFailedMessage: fake.remove,
  saveFailedMessage: fake.save,
}));
import { sendMessageAction, sendPreparedMessageAction, type SendMessageActionContext } from "./send-message";
import { saveEditedMessageAction, type SaveEditedMessageActionContext } from "./message-actions";
const payload = "__eclipse_media__:sticker:uploaded-file";
const draft: DecryptedMessage = { id: "optimistic:one", localId: "optimistic:one", senderId: "alice", text: payload, createdAt: "2026-11-11T09:41:00Z", pending: true };
function setup() {
  let messages = [draft];
  const historyUpdates = vi.fn();
  const errors = vi.fn();
  const context = {
    activeChat: { link: "importbot", chatType: "direct" }, activeConversation: { chatType: "direct", peer: { isBot: true } },
    selfId: "alice", currentUserIdRef: { current: "alice" }, selectedLinkRef: { current: "importbot" },
    t: (text: string) => text, replyToMessageId: null, beginMessageSend: vi.fn(), endMessageSend: vi.fn(),
    setMessages: (update: React.SetStateAction<DecryptedMessage[]>) => { historyUpdates(); messages = typeof update === "function" ? update(messages) : update; },
    setErrorText: errors, sanitizeMessages: (value: DecryptedMessage[]) => value,
    setMessageText: vi.fn(), setReplyToMessageId: vi.fn(), setStoryReplyTarget: vi.fn(),
    setPendingImage: vi.fn(), setPendingVideo: vi.fn(), setPendingAudio: vi.fn(), setPendingFile: vi.fn(), setPendingMediaBatch: vi.fn(),
    isMessageMarkedDeleted: () => false, openConversationRef: { current: vi.fn() },
  } as unknown as SendPreparedMessageActionContext;
  fake.outgoing.set(draft.id, draft);
  return { context, messages: () => messages, errors, historyUpdates };
}
beforeEach(() => { vi.stubGlobal("indexedDB", new IDBFactory()); setActiveE2EUserId("alice"); vi.restoreAllMocks(); vi.resetAllMocks(); fake.outgoing.clear(); clearMessageCooldowns(); fake.save.mockResolvedValue(undefined); fake.remove.mockResolvedValue(undefined); vi.spyOn(Date, "now").mockReturnValue(60_000); });
afterEach(() => { setActiveE2EUserId(null); vi.unstubAllGlobals(); });
const limited = () => new ApiRequestError("wait", 429, { code: "MESSAGE_RATE_LIMIT", retryAfterSeconds: 5, scope: "chat" });
it.each([
  serializeVoiceContent("https://example.com/voice.webm", 1000),
  serializeVideoContent("https://example.com/video.mp4", 1000, "", "note"),
])("blocks prepared recordings and manual retries during a call: %s", async content => {
  vi.spyOn(callPlayback, "isCallPlaybackActive").mockReturnValue(true);
  const state = setup();
  await sendPreparedMessageAction(state.context, content, { optimisticMessageId: draft.id });
  expect(fake.api).not.toHaveBeenCalled();
  expect(state.context.beginMessageSend).not.toHaveBeenCalled();
  expect(state.messages()).toHaveLength(1);
  expect(state.errors).toHaveBeenCalledWith("Запись голосовых и видеокружков недоступна во время звонка");
});
it.each(["Hello", payload, serializeVideoContent("https://example.com/video.mp4", 1000, "", "file")])("keeps other message types available during calls: %s", async content => {
  vi.spyOn(callPlayback, "isCallPlaybackActive").mockReturnValue(true);
  const state = setup();
  fake.api.mockResolvedValueOnce({ message: { id: "server-one", senderId: "alice", createdAt: "2026-11-11T09:41:00Z" } });
  await sendPreparedMessageAction(state.context, content, { optimisticMessageId: draft.id });
  expect(fake.api).toHaveBeenCalledOnce();
  expect(fake.remove).not.toHaveBeenCalled();
  expect(fake.outgoing.has(draft.id)).toBe(false);
});
it("keeps the original bubble and shows a rate failure immediately even when persistence is stalled", async () => {
  const state = setup(); fake.api.mockRejectedValue(limited()); fake.save.mockReturnValue(new Promise(() => {}));
  await expect(sendPreparedMessageAction(state.context, payload, { optimisticMessageId: draft.id, throwOnError: true })).resolves.toBeUndefined();
  expect(state.messages()).toHaveLength(1);
  expect(state.messages()[0]).toMatchObject({ id: draft.id, localId: draft.localId, createdAt: draft.createdAt, text: payload, pending: false, sendFailure: { kind: "rate_limit", retryAt: 65_000 } });
  expect(state.errors.mock.calls).toEqual([[null]]);
  expect(state.context.endMessageSend).toHaveBeenCalledOnce();
});
it("blocks another send locally during the cooldown and preserves the manual retry id on confirmation", async () => {
  const state = setup(); fake.api.mockRejectedValueOnce(limited());
  await sendPreparedMessageAction(state.context, payload, { optimisticMessageId: draft.id });
  await sendPreparedMessageAction(state.context, payload, { optimisticMessageId: draft.id });
  expect(fake.api).toHaveBeenCalledOnce();
  vi.spyOn(Date, "now").mockReturnValue(65_000);
  fake.api.mockResolvedValueOnce({ message: { id: "server-one", senderId: "alice", createdAt: "2026-11-11T09:42:00Z" } });
  await sendPreparedMessageAction(state.context, payload, { optimisticMessageId: draft.id, resetComposer: false });
  expect(JSON.parse(fake.api.mock.calls[1][1].body).requestId).toBe(draft.id);
  expect(state.messages()).toHaveLength(1);
  expect(state.messages()[0]).toMatchObject({ id: "server-one", localId: draft.id, pending: false, sendFailure: undefined, createdAt: draft.createdAt });
  expect(fake.remove).toHaveBeenCalledWith(draft.id);
});
it("keeps an unsuccessful manual retry available when the network fails", async () => {
  const state = setup(); fake.api.mockRejectedValueOnce(limited());
  await sendPreparedMessageAction(state.context, payload, { optimisticMessageId: draft.id });
  vi.spyOn(Date, "now").mockReturnValue(65_000); fake.api.mockRejectedValueOnce(new Error("offline"));
  await sendPreparedMessageAction(state.context, payload, { optimisticMessageId: draft.id });
  expect(state.messages()).toHaveLength(1);
  expect(state.messages()[0].sendFailure?.kind).toBe("rate_limit");
  expect(state.messages()[0].pending).toBe(false);
});
it("does not add an old account's failed message to the newly selected account", async () => {
  const state = setup();
  fake.api.mockImplementationOnce(async () => { state.context.currentUserIdRef.current = "bob"; throw limited(); });
  await sendPreparedMessageAction(state.context, payload, { optimisticMessageId: draft.id });
  expect(fake.save).not.toHaveBeenCalled();
  expect(fake.outgoing.has(draft.id)).toBe(false);
  expect(state.messages()[0].sendFailure).toBeUndefined();
});

let alice: Awaited<ReturnType<typeof createE2EIdentity>>, bob: string, attacker: string;
beforeAll(async () => { alice = await createE2EIdentity(); bob = (await createE2EIdentity()).publicKeyBase64; attacker = (await createE2EIdentity()).publicKeyBase64; });
function direct(publicKey: string) {
  storeE2EKeyPairToKeyring({ publicKeyBase64: alice.publicKeyBase64, privateKeyBase64: alice.privateKeyBase64!, makeActive: true });
  const state = setup();
  Object.assign(state.context, {
    activeChat: { link: "bob", chatType: "direct" },
    activeConversation: { chatType: "direct", peer: { id: "bob", link: "bob", publicKey } },
    selectedLinkRef: { current: "bob" }, ensureOwnE2EReady: vi.fn().mockResolvedValue(alice),
    peerPublicKeyByLinkRef: { current: {} }, animatedMessageIdsRef: { current: new Set() },
    setChats: vi.fn(), pendingDeleteRef: { current: null },
  });
  fake.api.mockResolvedValue({ message: { id: "server-one", createdAt: draft.createdAt } });
  return state;
}
it("pins first contact on the actual send path without claiming verification", async () => {
  const state = direct(bob);
  await sendPreparedMessageAction(state.context, "hello", { throwOnError: true });
  const sends = fake.api.mock.calls.filter(([url]) => String(url).startsWith("/api/chats/"));
  expect(sends).toHaveLength(1);
  expect((await readPeerTrust("alice", "bob"))?.verifiedAt).toBeNull();
  expect(JSON.parse(sends[0][1].body)).toMatchObject({ cipherText: expect.any(String), encryptedKeyForRecipient: expect.any(String) });
});
it("rejects server-supplied key substitution before submitting any message", async () => {
  await observePeerKey("alice", "bob", bob, "bob");
  const state = direct(attacker);
  await expect(sendPreparedMessageAction(state.context, "hello", { throwOnError: true })).rejects.toMatchObject({ code: "changed" });
  expect(fake.api).not.toHaveBeenCalled();
  expect((await readPeerTrust("alice", "bob"))?.publicKey).toBe(bob);
});
it("keeps the requested handle binding when the server changes both peer ID and canonical link", async () => {
  await observePeerKey("alice", "bob", bob, "bob");
  const state = direct(attacker);
  Object.assign(state.context.activeConversation!.peer!, { id: "fake-bob", link: "fake-canonical" });
  await expect(sendPreparedMessageAction(state.context, "hello", { throwOnError: true })).rejects.toMatchObject({ code: "identity" });
  expect(fake.api).not.toHaveBeenCalled();
});
it.each([undefined, { version: 1, ownKeyId: null, ownPublicKey: null }])("blocks stripped or downgraded secret metadata before identity fallback: %s", async secretCrypto => {
  const state = direct(attacker);
  Object.assign(state.context, { activeChat: { link: "secret-chat", chatType: "direct" }, selectedLinkRef: { current: "secret-chat" } });
  state.context.activeConversation!.secretCrypto = secretCrypto;
  await expect(sendPreparedMessageAction(state.context, "hello", { throwOnError: true })).rejects.toThrow("версией");
  expect(state.context.ensureOwnE2EReady).not.toHaveBeenCalled();
  expect(fake.api).not.toHaveBeenCalled();
});
it("checks a secret chat's peer pin on every send, including a stale conversation object", async () => {
  const own = await createSecretDeviceKey("alice");
  const secretCrypto = { version: 2, ownKeyId: own.deviceKeyId, ownPublicKey: own.devicePublicKey };
  await bindSecretDeviceKey("alice", "chat", secretCrypto, bob);
  const state = direct(attacker);
  Object.assign(state.context, { activeChat: { link: "secret-chat", chatType: "direct" }, selectedLinkRef: { current: "secret-chat" } });
  state.context.activeConversation!.secretCrypto = secretCrypto;
  await expect(sendPreparedMessageAction(state.context, "hello", { throwOnError: true })).rejects.toThrow("Ключ собеседника изменился");
  expect(fake.api).not.toHaveBeenCalled();
});
it.each(["group", "channel", "saved", "eclipse"] as const)("blocks relabelling a secret chat as %s before branching into another protocol", async chatType => {
  const state = direct(attacker);
  Object.assign(state.context, { activeChat: { link: "secret-chat", chatType: "direct" }, selectedLinkRef: { current: "secret-chat" } });
  state.context.activeConversation!.chatType = chatType;
  state.context.activeConversation!.secretCrypto = { version: 2, ownKeyId: "device", ownPublicKey: bob };
  await expect(sendPreparedMessageAction(state.context, "hello", { throwOnError: true })).rejects.toThrow("Тип секретного чата изменился");
  expect(state.context.ensureOwnE2EReady).not.toHaveBeenCalled(); expect(fake.api).not.toHaveBeenCalled();
});
it("applies the same key-change gate to edits and restores the original local bubble", async () => {
  await observePeerKey("alice", "bob", bob, "bob");
  const state = direct(attacker);
  const context = Object.assign(state.context, { editTarget: { id: draft.id, kind: "text" }, messageText: "edited", messages: [draft], chats: [],
    updateLastMessagePreviewAfterEdit: vi.fn(), setEditSaving: vi.fn(), setSending: vi.fn() }) as unknown as SaveEditedMessageActionContext;
  await saveEditedMessageAction(context);
  expect(fake.api).not.toHaveBeenCalled();
  expect(state.errors).toHaveBeenLastCalledWith(expect.stringContaining("Ключ собеседника изменился"));
  expect(state.messages()).toEqual([draft]);
});
it("blocks secret-chat edit downgrade without loading an account identity", async () => {
  const state = direct(attacker);
  Object.assign(state.context, { activeChat: { link: "secret-chat", chatType: "direct" } });
  state.context.activeConversation!.secretCrypto = { version: 1, ownKeyId: null, ownPublicKey: null };
  const context = Object.assign(state.context, { editTarget: { id: draft.id, kind: "text" }, messageText: "edited", messages: [draft], chats: [],
    updateLastMessagePreviewAfterEdit: vi.fn(), setEditSaving: vi.fn(), setSending: vi.fn() }) as unknown as SaveEditedMessageActionContext;
  await saveEditedMessageAction(context);
  expect(fake.api).not.toHaveBeenCalled(); expect(context.ensureOwnE2EReady).not.toHaveBeenCalled();
  expect(state.errors).toHaveBeenLastCalledWith(expect.stringContaining("версией"));
});

it("avoids a second history update for a fresh pending row and leaves next-draft controls untouched on ACK", async () => {
  const state = setup();
  let acknowledge!: (value: unknown) => void;
  fake.api.mockImplementationOnce(() => new Promise(resolve => { acknowledge = resolve; }));
  const result = sendPreparedMessageAction(state.context, payload, { optimisticMessageId: draft.id, composerAlreadySubmitted: true, replyToMessageId: "reply-1" });
  await vi.waitFor(() => expect(fake.api).toHaveBeenCalledOnce());
  expect(state.historyUpdates).not.toHaveBeenCalled();
  expect(JSON.parse(fake.api.mock.calls[0][1].body)).toMatchObject({ requestId: draft.id, replyToMessageId: "reply-1" });
  acknowledge({ message: { id: "server-one", senderId: "alice", createdAt: draft.createdAt } });
  await result;
  expect(state.historyUpdates).toHaveBeenCalledOnce();
  expect(state.messages()[0]).toMatchObject({ id: "server-one", localId: draft.id, pending: false });
  for(const setter of [state.context.setMessageText,state.context.setReplyToMessageId,state.context.setStoryReplyTarget,state.context.setPendingFile]) expect(setter).not.toHaveBeenCalled();
});

it("does not consume stale input or dispatch a send from an old composer", async () => {
  const clear = vi.fn(), submit = vi.fn(), optimistic = vi.fn();
  const context = { sendingMessageInFlightRef: { current: false }, ownsComposerDraft: () => false, messageText: "owner draft",
    setMessageText: clear, setReplyToMessageId: clear, setStoryReplyTarget: clear, sendPreparedMessage: submit, pushOptimisticMessage: optimistic,
  } as unknown as SendMessageActionContext;
  await sendMessageAction(context);
  expect(clear).not.toHaveBeenCalled(); expect(optimistic).not.toHaveBeenCalled(); expect(submit).not.toHaveBeenCalled();
  expect(context.sendingMessageInFlightRef.current).toBe(false);
});

it("returns rate-limit feedback to the submitted row, not to the next draft", async () => {
  const state = setup();
  fake.api.mockRejectedValueOnce(limited());
  await sendPreparedMessageAction(state.context, payload, { optimisticMessageId: draft.id, composerAlreadySubmitted: true });
  expect(state.messages()[0]).toMatchObject({ localId: draft.id, pending: false, sendFailure: { kind: "rate_limit" } });
  for (const setter of [state.context.setMessageText, state.context.setReplyToMessageId, state.context.setPendingFile]) expect(setter).not.toHaveBeenCalled();
});

it("finalizes an exact HTTP receipt without a send error if later local bookkeeping rejects", async () => {
  const state = direct(bob);
  const bookkeeping = vi.spyOn(sendBookkeeping, "acknowledgeV3Outgoing").mockRejectedValueOnce(new Error("synthetic local write failure"));
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  fake.api.mockResolvedValue({ message: { id: "committed", senderId: "alice", createdAt: draft.createdAt } });
  await sendPreparedMessageAction(state.context, payload, { optimisticMessageId: draft.id });
  expect(bookkeeping).toHaveBeenCalledOnce();
  expect(warning).toHaveBeenCalledOnce();
  expect(state.errors.mock.calls).toEqual([[null]]);
  expect(state.messages()).toHaveLength(1);
  expect(state.messages()[0]).toMatchObject({ id: "committed", localId: draft.id, pending: false });
});

it("does not suppress the error for a different sender or an unaccepted HTTP request", async () => {
  const state = direct(bob);
  vi.spyOn(sendBookkeeping, "acknowledgeV3Outgoing").mockRejectedValueOnce(new Error("unconfirmed bookkeeping result"));
  fake.api.mockResolvedValue({ message: { id: "wrong-sender", senderId: "bob", createdAt: draft.createdAt } });
  await sendPreparedMessageAction(state.context, payload, { optimisticMessageId: draft.id });
  expect(state.errors).toHaveBeenLastCalledWith("unconfirmed bookkeeping result");
  expect(state.messages()).toHaveLength(0);
  const failure = setup();
  fake.api.mockRejectedValueOnce(new Error("HTTP send rejected"));
  await sendPreparedMessageAction(failure.context, payload, { optimisticMessageId: draft.id });
  expect(failure.errors).toHaveBeenLastCalledWith("HTTP send rejected");
});
