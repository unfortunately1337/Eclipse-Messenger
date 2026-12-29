import { afterEach, describe, expect, it, vi } from "vitest";
import { ENCRYPTED_MESSAGE_UNAVAILABLE_TEXT } from "../chat-message-transport";
import { cacheConversationSnapshot, loadConversationSessionCache, loadConversationPersistentCache, clearChatMemoryCaches, decryptWithTextCache, normalizeConversationCacheSnapshot, readConversationMemoryCache, writeConversationMemoryCache } from "./chat-cache";
import { type ConversationCacheSnapshot } from "../types";

afterEach(() => { clearChatMemoryCaches(); vi.unstubAllGlobals(); });

describe("chat cache lifetime after module extraction", () => {
  it("keeps cached conversation history isolated by account", () => {
    const snapshot: ConversationCacheSnapshot = {
      savedAt: Date.now(), selfId: "account-a",
      conversation: { conversationId: "conversation", chatType: "direct", messages: [] },
      messages: [],
    };
    writeConversationMemoryCache("account-a", "peer", "direct", snapshot);
    expect(readConversationMemoryCache("account-a", "peer", "direct")).toBe(snapshot);
    expect(readConversationMemoryCache("account-b", "peer", "direct")).toBeNull();
  });

  it("only restores cached community history with membership or ownership", () => {
    const snapshot: ConversationCacheSnapshot = {
      savedAt: Date.now(),
      selfId: "reader",
      conversation: {
        chatType: "channel",
        conversationId: "channel:one",
        channel: { id: "one", link: "one", name: "One", ownerId: "owner", isSubscribed: false, subscribersCount: "1" },
        messages: [],
      },
      messages: [{ id: "message", senderId: "owner", text: "History", createdAt: new Date().toISOString() }],
    };
    expect(normalizeConversationCacheSnapshot(snapshot, "reader")).toBeNull();
    snapshot.conversation.channel!.isSubscribed = true;
    expect(normalizeConversationCacheSnapshot(snapshot, "reader")?.messages).toEqual(snapshot.messages);

    snapshot.conversation = {
      chatType: "group",
      conversationId: "group:one",
      group: { id: "one", link: "one", name: "One", ownerId: "owner" },
      messages: [],
    };
    expect(normalizeConversationCacheSnapshot(snapshot, "reader")).toBeNull();
    snapshot.conversation.group!.myRole = "member";
    expect(normalizeConversationCacheSnapshot(snapshot, "reader")?.messages).toEqual(snapshot.messages);
  });

  it("shares an in-flight decryption instead of decrypting the same payload twice", async () => {
    let resolve!: (text: string) => void;
    const decrypt = vi.fn(() => new Promise<string>(done => { resolve = done; }));
    const first = decryptWithTextCache("same-payload", decrypt);
    const second = decryptWithTextCache("same-payload", decrypt);
    resolve("Содержимое сообщения");
    expect(await first).toBe("Содержимое сообщения");
    expect(await second).toBe("Содержимое сообщения");
    expect(decrypt).toHaveBeenCalledTimes(1);
  });

  it("does not repopulate plaintext after an account switch clears the cache", async () => {
    let resolve!: (text: string) => void;
    const pending = decryptWithTextCache("old-account", () => new Promise<string>(done => { resolve = done; }));
    clearChatMemoryCaches();
    resolve("Сообщение предыдущего аккаунта");
    expect(await pending).toBe(ENCRYPTED_MESSAGE_UNAVAILABLE_TEXT);
    expect(await decryptWithTextCache("old-account", async () => "Новое сообщение")).toBe("Новое сообщение");
  });
});

describe("deleted message cleanup", () => {
  function storage() {
    const data = new Map<string,string>();
    return {
      getItem: (key:string) => data.get(key) ?? null,
      setItem: (key:string,value:string) => data.set(key, value),
      removeItem: (key:string) => { data.delete(key); },
      values: () => [...data.values()].join(" "),
    };
  }
  function prepare() {
    const localStorage = storage(), sessionStorage = storage();
    vi.stubGlobal("window", { localStorage, sessionStorage });
    vi.stubGlobal("navigator", { onLine: true });
    const row = { id: "one", text: "original text", senderId: "sender", createdAt: new Date().toISOString() };
    const snapshot: ConversationCacheSnapshot = {
      savedAt: Date.now(), selfId: "me", conversation: { conversationId: "chat", chatType: "direct", messages: [
        { ...row, cipherText: "old ciphertext", iv: "iv", encryptedKey: "wrapped" },
      ] }, messages: [row],
    };
    cacheConversationSnapshot("me", "friend", snapshot);
    return { localStorage, sessionStorage, snapshot, row };
  }
  it("never retains the transport copy after a message is removed", () => {
    const { localStorage, sessionStorage, snapshot, row } = prepare();
    const messages = [{ ...row, id: "two", text: "keep me" }];
    cacheConversationSnapshot("me", "friend", { ...snapshot, messages });
    for (const store of [localStorage, sessionStorage]) {
      expect(store.values()).not.toContain("original text");
      expect(store.values()).not.toContain("old ciphertext");
      expect(store.values()).toContain("keep me");
    }
    expect(readConversationMemoryCache("me", "friend", "direct")?.conversation.messages).toEqual([]);
    expect(snapshot.conversation.messages).toHaveLength(1);
  });
  it("does not leave an older snapshot behind when a replacement exceeds the cache budget", () => {
    const { localStorage, sessionStorage, snapshot, row } = prepare();
    cacheConversationSnapshot("me", "friend", { ...snapshot, messages: [{ ...row, text:"a".repeat(510000) }] });
    expect(loadConversationPersistentCache("me","friend","direct")).toBeNull();
    expect(loadConversationSessionCache("me","friend","direct")).toBeNull();
    expect(localStorage.values()+sessionStorage.values()).not.toContain("original text");
  });
  it("drops the old snapshot even when only one storage area is full", () => {
    const { localStorage, sessionStorage, snapshot, row } = prepare();
    localStorage.setItem = () => { throw new Error("quota"); };
    cacheConversationSnapshot("me", "friend", { ...snapshot, conversation: {...snapshot.conversation, messages:[]}, messages: [{ ...row, text:"edited" }] });
    expect(localStorage.values()).toBe("");
    expect(sessionStorage.values()).toContain("edited");
  });
});
