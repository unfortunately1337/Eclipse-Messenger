import type { ConversationChatType } from "../types";

// Deletion confirmations carry no message content and are never persisted.
// Only publish after the undo window has closed and the server has committed.
export type DeletionEvent = { link: string; type: ConversationChatType; ids: string[] | null };

function openChannel(owner: string) {
  try {
    if (typeof window !== "undefined" && window.BroadcastChannel)
      return new window.BroadcastChannel("eclipse:removed:" + owner);
  } catch { /* Browser storage partition is unavailable. */ }
}

export function publishDeletion(owner: string | null | undefined, change: DeletionEvent) {
  if (!owner || change.ids?.length === 0 || change.link.startsWith("secret-")) return;
  const channel = openChannel(owner);
  try { channel?.postMessage(change); }
  catch { /* WebSocket resync will pick up committed deletions. */ }
  finally { channel?.close(); }
}

export function listenForDeletions(owner: string, receive: (change: DeletionEvent) => void) {
  const channel = openChannel(owner);
  if (!channel) return () => {};
  channel.onmessage = ({ data }: MessageEvent<DeletionEvent>) => {
    if (!data || !["direct","saved","group","channel","eclipse"].includes(data.type) ||
        typeof data.link !== "string" || !data.link || data.link.startsWith("secret-")) return;
    if (data.ids !== null && (!Array.isArray(data.ids) || !data.ids.length ||
        !data.ids.every(id => typeof id === "string" && id.length > 0 && id.length <= 128))) return;
    receive(data);
  };
  return () => channel.close();
}
