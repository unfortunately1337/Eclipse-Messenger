import { prisma } from "./prisma";
import { triggerRealtimeChannels, userPrivateChannel } from "./realtime";

/** A readiness hint carries no public/private key material. */
export async function notifyIdentityReady(userId:string) {
  const peers=await prisma.$queryRaw<Array<{userId:string}>>`
    SELECT DISTINCT other."userId" FROM "ConversationParticipant" own
    JOIN "Conversation" conv ON conv."id"=own."conversationId"
    JOIN "ConversationParticipant" other ON other."conversationId"=own."conversationId"
    WHERE own."userId"=${userId} AND conv."type"='direct'
  `;
  await triggerRealtimeChannels({channels:[...new Set([userId,...peers.map(peer=>peer.userId)])].map(userPrivateChannel),name:"identity:key-ready",data:{userId}});
}
