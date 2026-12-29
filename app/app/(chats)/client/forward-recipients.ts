import type { ChatSummary } from "../types";
import type { ForwardRecipient } from "../components/common/ForwardRecipientPicker";
type Contact = { id: string; link: string; alias?: string; displayName?: string; avatarUrl?: string | null };
export function buildForwardRecipients({chats,contactsForAdd,selfId,selfLink,forwardPickerMode,t}:{chats: readonly ChatSummary[];contactsForAdd: readonly Contact[];selfId: string | null;selfLink?: string;forwardPickerMode: "share" | "forward";t:(s:string)=>string}): ForwardRecipient[] {
  const saved = chats.find(chat => chat.chatType === "saved");
  const result: ForwardRecipient[] = [{ id: selfId || "saved", link: saved?.link || selfLink || "", name: t("Избранное"), chatType: "saved" }];
  const seen = new Set<string>();
  for (const chat of chats) {
    if (chat.link.startsWith("secret-") || (chat.isBot && forwardPickerMode !== "share") || chat.peerId === selfId) continue;
    if (chat.chatType === "group" || chat.chatType === "channel") {
      if (chat.canSendMessages === true) {
        result.push({ id: chat.peerId, link: chat.link, name: chat.displayName, avatarUrl: chat.avatarUrl, chatType: chat.chatType });
      }
      continue;
    }
    if ((chat.chatType ?? "direct") !== "direct") continue;
    seen.add(chat.peerId);
    const contact = contactsForAdd.find(contact => contact.id === chat.peerId);
    result.push({ id: chat.peerId, link: chat.link, name: contact?.alias || chat.displayName, avatarUrl: chat.avatarUrl, isBot: Boolean(chat.isBot), chatType: "direct" });
  }
  for (const contact of contactsForAdd) if (!seen.has(contact.id) && contact.id !== selfId) result.push({ id: contact.id, link: contact.link, name: contact.alias || contact.displayName || contact.link, avatarUrl: contact.avatarUrl, chatType: "direct" });
  return result.filter(recipient => recipient.link);

}
