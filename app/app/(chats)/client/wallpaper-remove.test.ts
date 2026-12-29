import { beforeEach, expect, it, vi } from "vitest";
import type { ChatSummary, ConversationResponse } from "../types";
const fake = vi.hoisted(() => ({ api: vi.fn(), toast: vi.fn() }));
vi.mock("@/lib/client/http", () => ({ apiRequest: fake.api }));
vi.mock("@/lib/client/app-toast", () => ({ showAppToast: fake.toast }));
vi.mock("./chat-cache", () => ({}));
import { handleRemoveWallpaperAction } from "./contact-actions";
beforeEach(() => vi.resetAllMocks());
function setup() {
  let conversation = { peer: { link: "bot" }, wallpaperUrl: "/media/old", wallpaperPosY: 25 } as ConversationResponse;
  let chats = [{ link: "bot", wallpaperUrl: "/media/old", wallpaperPosY: 25 }, { link: "other", wallpaperUrl: "/media/other" }] as ChatSummary[];
  const context = { link: "bot", previousWallpaper: { wallpaperUrl: "/media/old", wallpaperPosY: 25 }, t: (s: string) => s,
    setUploadingWallpaper: vi.fn(),
    setActiveConversation: (update: React.SetStateAction<ConversationResponse | null>) => { conversation = (typeof update === "function" ? update(conversation) : update)!; },
    setChats: (update: React.SetStateAction<ChatSummary[]>) => { chats = typeof update === "function" ? update(chats) : update; },
  };
  return { context, current: () => conversation, chats: () => chats, navigate: () => { conversation = { peer: { link: "other" }, wallpaperUrl: "/media/other" } as ConversationResponse; } };
}
it("clears the wallpaper immediately and saves the reset without changing the other chat", async () => {
  const state = setup(); let finish!: () => void;
  fake.api.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
  const task = handleRemoveWallpaperAction(state.context);
  expect(state.current().wallpaperUrl).toBeNull();
  expect(state.chats()[1].wallpaperUrl).toBe("/media/other");
  expect(JSON.parse(fake.api.mock.calls[0][1].body)).toEqual({ wallpaperUrl: null, wallpaperPosY: null, notifyPeer: false });
  finish(); await task;
  expect(state.context.setUploadingWallpaper).toHaveBeenLastCalledWith(false);
});
it("restores the target chat on failure without replacing a newly opened chat", async () => {
  const state = setup(); let fail!: (e: Error) => void;
  fake.api.mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
  const task = handleRemoveWallpaperAction(state.context); state.navigate(); fail(new Error("offline")); await task;
  expect(state.current().wallpaperUrl).toBe("/media/other");
  expect(state.chats()[0].wallpaperUrl).toBe("/media/old");
  expect(fake.toast).toHaveBeenLastCalledWith({ type: "error", title: "offline" });
});
