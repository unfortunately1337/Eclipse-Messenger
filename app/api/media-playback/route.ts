import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireUserFromRequest } from "@/lib/server/auth";
import { verifyCsrf } from "@/lib/server/csrf";
import { applyCors, handleOptions, jsonError, jsonOk } from "@/lib/server/http";
import { prisma } from "@/lib/server/prisma";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { readJsonBody } from "@/lib/server/request-body";
import { triggerRealtimeChannels, userPrivateChannel } from "@/lib/server/realtime";

const id = z.string().min(1).max(160);
const input = z.union([z.strictObject({ ids: z.array(id).min(1).max(80) }), z.strictObject({ played: id })]);

async function author(messageId: string, viewerId: string) {
  const direct = await prisma.message.findFirst({
    where: { id: messageId, isSystemMessage: false, conversation: {
      type: { in: ["direct", "saved"] }, participants: { some: { userId: viewerId } },
    } }, select: { senderId: true, conversation: { select: { type: true } } },
  });
  if (direct) return direct.senderId !== viewerId || direct.conversation.type === "saved" ? direct.senderId : null;
  const group = await prisma.groupMessage.findFirst({
    where: { id: messageId, senderId: { not: viewerId }, group: { members: { some: { userId: viewerId } } } },
    select: { senderId: true },
  });
  if (group) return group.senderId;
  const channel = await prisma.channelPost.findFirst({
    where: { id: messageId, authorId: { not: viewerId }, channel: { OR: [{ ownerId: viewerId }, { subscribers: { some: { userId: viewerId } } }] } },
    select: { authorId: true },
  });
  return channel?.authorId;
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user: { id: viewerId } } = await requireUserFromRequest(req);
    await enforceRateLimit({ key: "playback:" + viewerId, limit: 180, windowSeconds: 60 });
    const data = input.parse(await readJsonBody(req, 16384));
    if ("ids" in data) {
      // Only expose the viewer's own status and whether anyone played their outgoing media.
      const rows = await prisma.mediaPlayback.findMany({
        where: { messageId: { in: data.ids }, OR: [{ viewerId }, { senderId: viewerId }] },
        distinct: ["messageId"], select: { messageId: true },
      });
      return applyCors(req, jsonOk({ ids: rows.map(row => row.messageId) }));
    }
    const messageId = data.played;
    const senderId = await author(messageId, viewerId);
    if (senderId) {
      const result = await prisma.mediaPlayback.createMany({ data: [{ senderId, viewerId, messageId }], skipDuplicates: true });
      if (result.count) await triggerRealtimeChannels({
        channels: [userPrivateChannel(viewerId), userPrivateChannel(senderId)],
        name: "message:played", data: { messageId },
      }).catch(() => undefined);
    }
    return applyCors(req, jsonOk({ ok: true, playedBy: senderId ? viewerId : undefined }));
  } catch (error) { return applyCors(req, jsonError(error)); }
}

export function OPTIONS(req: NextRequest) { return handleOptions(req); }
