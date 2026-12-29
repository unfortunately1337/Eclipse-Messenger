import { describe, it, expect } from "vitest";
import { filterFolder, folderKey, folderTypes, markChat, removeChatFromFolder, validFolderName, type ChatFolder } from "./chat-folders";
import type { ChatSummary } from "@/app/app/(chats)/types";

const chats = ["direct", "direct", "group", "channel", "saved", "eclipse"].map((chatType, index) => ({
  chatType, isBot: index === 1, link: "chat" + index, conversationId: String(index),
})) as ChatSummary[];
const folder: ChatFolder = { id: "folder", name: "Test", types: ["groups"], include: [], exclude: [], skipMuted: false, skipRead: false };
const filter = (f?: ChatFolder) => filterFolder(chats, f, new Map([["chat0", 2], ["chat2", 1]]), new Set(["chat2"]));

describe("chat folders", () => {
  it("preserves All and distinguishes bots from people", () => {
    expect(filter()).toBe(chats);
    expect(filter({...folder, types: ["personal"]})).toEqual([chats[0]]);
    expect(filter({...folder, types: ["bots"]})).toEqual([chats[1], chats[5]]);
    expect(filter({...folder, types: [...folderTypes]})).toEqual(chats);
  });
  it("keeps the original order and moves a chat between include and exclude", () => {
    const key = folderKey(chats[0]);
    const both = markChat(folder, key, "include");
    expect(filter(both)).toEqual([chats[0], chats[2]]);
    const without = markChat(both, key, "exclude");
    expect(without.include).toEqual([]);
    expect(filter(markChat(without, folderKey(chats[2]), "exclude"))).toEqual([]);
    expect(filter(folder)).toEqual([chats[2]]);
  });
  it("evaluates dynamic exceptions even for manual additions", () => {
    expect(filter({...folder, skipRead: true, skipMuted: true, include: chats.map(folderKey)})).toEqual([chats[0]]);
  });
  it("removes a manually included chat or excludes a type-matched chat", () => {
    const manualFolder: ChatFolder = { ...folder, types: [], include: [folderKey(chats[0]), folderKey(chats[1])] };
    const afterManual = removeChatFromFolder(manualFolder, chats[0]);
    expect(afterManual.include).toEqual([folderKey(chats[1])]);
    expect(afterManual.exclude).toEqual([]);
    expect(filter(afterManual)).toEqual([chats[1]]);

    const afterTyped = removeChatFromFolder(folder, chats[2]);
    expect(afterTyped.exclude).toEqual([folderKey(chats[2])]);
    expect(filter(afterTyped)).toEqual([]);

    const both = markChat(folder, folderKey(chats[2]), "include");
    const afterBoth = removeChatFromFolder(both, chats[2]);
    expect(afterBoth.include).toEqual([]);
    expect(afterBoth.exclude).toEqual([folderKey(chats[2])]);
    expect(filter(afterBoth)).toEqual([]);
  });
  it("counts animated tokens and joined emoji as one character each", () => {
    expect(validFolderName("👨‍👩‍👧‍👦".repeat(23) + "\uE000tg-" + "a".repeat(24) + "\uE001")).toBe(true);
    expect(validFolderName("x".repeat(25))).toBe(false);
    expect(validFolderName("\uE000broken")).toBe(false);
    expect(validFolderName("  ")).toBe(false);
  });
});
