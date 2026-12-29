import type { ChatSummary } from "@/app/app/(chats)/types";

export const folderTypes = ["personal", "groups", "channels", "bots", "saved"] as const;
export type FolderType = typeof folderTypes[number];
export type ChatFolder = {
  id: string;
  name: string;
  types: FolderType[];
  include: string[];
  exclude: string[];
  skipRead: boolean;
  skipMuted: boolean;
};
export type FolderDocument = { owner: string; version: number; folders: ChatFolder[] };
export const folderKey = (chat: ChatSummary) => (chat.chatType ?? "direct") + ":" + chat.conversationId;

export function folderType(chat: ChatSummary): FolderType {
  if (chat.chatType === "group") return "groups";
  if (chat.chatType === "channel") return "channels";
  if (chat.chatType === "saved") return "saved";
  if (chat.chatType === "eclipse" || chat.isBot) return "bots";
  return "personal";
}

export function filterFolder(chats: ChatSummary[], folder: ChatFolder | undefined,
  unread: ReadonlyMap<string, number>, muted: ReadonlySet<string>) {
  if (!folder) return chats;
  const included = new Set(folder.include);
  const excluded = new Set(folder.exclude);
  return chats.filter(chat => {
    const key = folderKey(chat);
    return !excluded.has(key) && (!folder.skipRead || (unread.get(chat.link) ?? chat.unreadCount ?? 0) > 0)
      && (!folder.skipMuted || !muted.has(chat.link))
      && (included.has(key) || folder.types.includes(folderType(chat)));
  });
}

export function markChat(folder: ChatFolder, key: string, field: "include" | "exclude"): ChatFolder {
  const remove = folder[field].includes(key);
  const next = { ...folder, include: folder.include.filter(id => id !== key), exclude: folder.exclude.filter(id => id !== key) };
  if (!remove) next[field].push(key);
  return next;
}

export function removeChatFromFolder(folder: ChatFolder, chat: ChatSummary): ChatFolder {
  const key = folderKey(chat);
  const include = folder.include.filter(id => id !== key);
  const exclude = folder.exclude.filter(id => id !== key);
  if (folder.types.includes(folderType(chat))) {
    return { ...folder, include, exclude: [...exclude, key] };
  }
  return { ...folder, include, exclude };
}

const segments = new Intl.Segmenter("ru", { granularity: "grapheme" });
export function validFolderName(name: string) {
  const plain = name.replace(/\uE000tg-[a-f0-9]{24}\uE001/g, "x");
  return name.length <= 960 && !!plain.replace(/[\s\p{Cf}\uFE0F]/gu, "") &&
    !/[\p{Cc}\uE000\uE001]/u.test(plain) && Array.from(segments.segment(plain)).length <= 24;
}
