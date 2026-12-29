import { prisma } from "./prisma";
import { triggerRealtimeChannels, userPrivateChannel } from "./realtime";
import { invalidateChatListPayloadCache } from "./chat-list";

/** Publish only to current members and the removed member's own devices. */
export async function notifyCommunityMembership(kind: "group" | "channel", id: string, link: string, removedIds: string[] = []) {
  const rows = kind === "group"
    ? await prisma.$queryRaw<Array<{userId:string}>>`SELECT "userId" FROM "GroupMember" WHERE "groupId" = ${id}`
    : await prisma.$queryRaw<Array<{userId:string}>>`SELECT "userId" FROM "ChannelSubscriber" WHERE "channelId" = ${id} UNION SELECT "ownerId" AS "userId" FROM "Channel" WHERE "id" = ${id}`;
  const users = [...new Set(rows.map(row=>row.userId))];
  await invalidateChatListPayloadCache([...users,...removedIds]);
  await triggerRealtimeChannels({channels:users.map(userPrivateChannel),name:"community:members-changed",data:{chatType:kind,link,id}});
  await triggerRealtimeChannels({channels:removedIds.filter(user=>!users.includes(user)).map(userPrivateChannel),name:"community:members-changed",data:{chatType:kind,link,id,removed:true}});
}
