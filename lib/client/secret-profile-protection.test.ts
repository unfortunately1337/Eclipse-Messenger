import { expect, it } from "vitest";
import type { ConversationResponse } from "@/app/app/(chats)/types";
import { secretProfileProtection } from "./secret-profile-protection";

const conversation = { chatType: "direct", conversationId: "secret:chat", peer: { id: "bob", publicKey: "device-peer-key" }, secretCrypto: { version: 2, ownKeyId: "device", ownPublicKey: "device-own-key" } } as ConversationResponse;
it("shows the protection panel only for the peer of the selected secret chat", () => {
  expect(secretProfileProtection("secret-chat", conversation, "bob")).toEqual({ chatId: "chat", version: 2, ownKey: "device-own-key", peerKey: "device-peer-key" });
  expect(secretProfileProtection("bob", { ...conversation, conversationId: "ordinary-chat" }, "bob")).toBeNull();
  expect(secretProfileProtection("secret-chat", conversation, "someone-from-search")).toBeNull();
});
it("does not reuse a secret badge during a conversation switch or for group profiles", () => {
  expect(secretProfileProtection("secret-other", conversation, "bob")).toBeNull();
  expect(secretProfileProtection(null, conversation, "bob")).toBeNull();
  expect(secretProfileProtection("secret-chat", null, "bob")).toBeNull();
  expect(secretProfileProtection("secret-chat", { ...conversation, chatType: "group" }, "bob")).toBeNull();
});
it("keeps the panel available to explain a legacy secret chat without suggesting that sending is allowed", () => {
  expect(secretProfileProtection("secret-chat", { ...conversation, secretCrypto: undefined }, "bob")?.version).toBe(0);
});
