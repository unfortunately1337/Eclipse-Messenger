import { Prisma } from "@prisma/client";
import { findDirectConversation, ECLIPSE_DIALOG_LINK, SAVED_DIALOG_LINK } from "./chat";
import { invalidateChatListPayloadCache } from "./chat-list";
import { prisma } from "./prisma";
import { triggerRealtimeEvent, userPrivateChannel } from "./realtime";
import { visibleMessageSql } from "./message-visibility";

type Actor = { id: string; link: string };
type PrivateTarget = { type: "direct"; peer: Actor } | { type: "saved" | "eclipse" };
type DeleteMode = "mine" | "everyone";

// Keep bulk hides in the database, including automatic read-and-delete. The
// visibility trigger removes the body in the same transaction on the last hide.
export function hideDirectMessages(
  userId: string,
  conversationId: string,
  selection: { id: string } | { ids: string[] } | { senderId: string; through: Date } | "all",
) {
  const predicate = selection === "all" ? Prisma.empty
    : "id" in selection ? Prisma.sql`AND m.id = ${selection.id}`
    : "ids" in selection ? Prisma.sql`AND m.id = ANY(${selection.ids}::text[])`
    : Prisma.sql`AND m."senderId" = ${selection.senderId} AND m."createdAt" <= ${selection.through}`;
  return prisma.$executeRaw`
    INSERT INTO "HiddenChatMessage" (id, "userId", "chatType", "messageId")
    SELECT gen_random_uuid()::text, ${userId}, 'direct', m.id FROM "Message" m
    JOIN "ConversationParticipant" p ON p."conversationId" = m."conversationId" AND p."userId" = ${userId}
    WHERE m."conversationId" = ${conversationId} ${predicate}
      ${visibleMessageSql(userId, "direct", Prisma.sql`m.id`)}
    ORDER BY m.id
    ON CONFLICT ("userId", "chatType", "messageId") DO NOTHING
  `;
}

export async function deletePrivateMessages(
  actor: Actor, target: PrivateTarget, mode: DeleteMode, messageId: string | null,
) {
  const audience = [{ id: actor.id, fromLink: target.type === "direct" ? target.peer.link
    : target.type === "saved" ? SAVED_DIALOG_LINK : ECLIPSE_DIALOG_LINK }];
  let count = 0;
  if (target.type === "direct") {
    const conversationId = await findDirectConversation(actor.id, target.peer.id);
    if (conversationId) {
      if (mode === "mine") {
        count = await hideDirectMessages(actor.id, conversationId, messageId ? { id: messageId } : "all");
      } else {
        const scope = { type: "direct", participants: { some: { userId: actor.id } } };
        count = messageId
          ? (await prisma.message.deleteMany({ where: { id: messageId, conversationId, conversation: scope } })).count
          : (await prisma.conversation.deleteMany({ where: { id: conversationId, ...scope } })).count;
        if (count) audience.push({ id: target.peer.id, fromLink: actor.link });
      }
    }
  } else {
    // Saved and system dialogs have a single owner. There is no second copy
    // to preserve, and deleting an absent dialog must not create one.
    count = (await prisma.message.deleteMany({ where: {
      ...(messageId ? { id: messageId } : {}),
      conversation: { type: target.type, ownerUserId: actor.id, isSystem: true },
      ...(target.type === "eclipse" ? { isSystemMessage: true } : {}),
    } })).count;
  }

  await invalidateChatListPayloadCache(audience.map(person => person.id)).catch(() => {});
  if (count) await Promise.allSettled(audience.map(person => triggerRealtimeEvent({
    channel: userPrivateChannel(person.id),
    name: messageId ? "message:deleted" : "chat:deleted",
    data: { chatType: target.type, fromLink: person.fromLink, fromUserId: actor.id, ...(messageId ? { id: messageId } : {}) },
  })));
  return { deleted: true, mode, ...(messageId ? { messageId } : { scope: "chat" }), ...(!count ? { alreadyDeleted: true } : {}) };
}
