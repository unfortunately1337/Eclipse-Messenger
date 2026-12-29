import { unpackVote } from "@/lib/poll";
import { readJsonBody } from "@/lib/server/request-body";
import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/server/prisma";
import { requireUserFromRequest } from "@/lib/server/auth";
import { verifyCsrf, ensureCsrfCookie } from "@/lib/server/csrf";
import { applyCors, handleOptions, jsonError, jsonOk, HttpError } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { triggerRealtimeEvent, userPrivateChannel } from "@/lib/server/realtime";

const voteSchema = z.object({
  messageId: z.string().min(1),
  optionIdx: z.number().int().min(-1023).max(9).nullable(),
});

async function verifyAccessAndGetChatDetails(messageId: string, userId: string) {
  // Use parameterized SQL so reading pollRules never breaks against a stale dev PrismaClient DMMF.
  const [directMsg] = await prisma.$queryRaw<{ id: string; pollRules: unknown; conversationId: string }[]>`
    SELECT "id", "pollRules", "conversationId" FROM "Message" WHERE "id" = ${messageId} LIMIT 1
  `;
  if (directMsg) {
    const participant = await prisma.conversationParticipant.findFirst({
      where: { conversationId: directMsg.conversationId, userId },
    });
    if (!participant) throw new HttpError(403, "Forbidden");
    
    const otherParticipants = await prisma.conversationParticipant.findMany({
      where: { conversationId: directMsg.conversationId, userId: { not: userId } },
      select: { userId: true },
    });

    return {
      rules: directMsg.pollRules,
      chatType: "direct" as const,
      groupLink: null,
      recipients: otherParticipants.map(p => p.userId),
    };
  }

  const [groupMsg] = await prisma.$queryRaw<{ id: string; pollRules: unknown; groupId: string; groupLink: string }[]>`
    SELECT gm."id", gm."pollRules", gm."groupId", g."link" AS "groupLink"
    FROM "GroupMessage" gm
    JOIN "Group" g ON g."id" = gm."groupId"
    WHERE gm."id" = ${messageId}
    LIMIT 1
  `;
  if (groupMsg) {
    const member = await prisma.groupMember.findFirst({
      where: { groupId: groupMsg.groupId, userId },
    });
    if (!member) throw new HttpError(403, "Forbidden");

    const otherMembers = await prisma.groupMember.findMany({
      where: { groupId: groupMsg.groupId, userId: { not: userId } },
      select: { userId: true },
    });

    return {
      rules: groupMsg.pollRules,
      chatType: "group" as const,
      groupLink: groupMsg.groupLink,
      recipients: otherMembers.map(m => m.userId),
    };
  }

  const [channelMsg] = await prisma.$queryRaw<{ id: string; pollRules: unknown; channelId: string; channelLink: string; ownerId: string }[]>`
    SELECT cp."id", cp."pollRules", cp."channelId", c."link" AS "channelLink", c."ownerId"
    FROM "ChannelPost" cp
    JOIN "Channel" c ON c."id" = cp."channelId"
    WHERE cp."id" = ${messageId}
    LIMIT 1
  `;
  if (channelMsg) {
    const subscriber = await prisma.channelSubscriber.findFirst({
      where: { channelId: channelMsg.channelId, userId },
    });
    if (!subscriber && channelMsg.ownerId !== userId) {
      throw new HttpError(403, "Forbidden");
    }

    const otherSubscribers = await prisma.channelSubscriber.findMany({
      where: { channelId: channelMsg.channelId, userId: { not: userId } },
      select: { userId: true },
    });
    const recipients = otherSubscribers.map(s => s.userId);
    if (channelMsg.ownerId !== userId) {
      recipients.push(channelMsg.ownerId);
    }

    return {
      rules: channelMsg.pollRules,
      chatType: "channel" as const,
      groupLink: channelMsg.channelLink,
      recipients,
    };
  }

  throw new HttpError(404, "Message not found");
}

type PollVoteRow = { userId: string; optionIdx: number };

async function loadPollVotes(messageId: string): Promise<PollVoteRow[]> {
  return prisma.pollVote.findMany({
    where: { messageId },
    select: { userId: true, optionIdx: true },
  });
}

function summarizePollVotes(messageId: string, votes: PollVoteRow[]) {
  const optionCounts: Record<number, number> = {};
  const userVotes = new Map<string, number>();
  for (const v of votes) {
    for (const index of unpackVote(v.optionIdx)) optionCounts[index] = (optionCounts[index] || 0) + 1;
    userVotes.set(v.userId, v.optionIdx);
  }
  return { messageId, totalVotes: votes.length, optionCounts, userVotes };
}

function projectPollResults(summary: ReturnType<typeof summarizePollVotes>, currentUserId: string) {
  return {
    messageId: summary.messageId,
    totalVotes: summary.totalVotes,
    optionCounts: summary.optionCounts,
    userVotedOptionIdx: summary.userVotes.get(currentUserId) ?? null,
  };
}

async function buildPollResults(messageId: string, currentUserId: string) {
  const votes = await loadPollVotes(messageId);
  return projectPollResults(summarizePollVotes(messageId, votes), currentUserId);
}

export async function OPTIONS(req: NextRequest) {
  return handleOptions(req);
}

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireUserFromRequest(req);
    const messageId = req.nextUrl.searchParams.get("messageId");
    if (!messageId) {
      throw new HttpError(400, "Missing messageId");
    }

    await verifyAccessAndGetChatDetails(messageId, user.id);
    const results = await buildPollResults(messageId, user.id);

    const res = jsonOk(results);
    ensureCsrfCookie(req, res);
    return applyCors(req, res);
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user } = await requireUserFromRequest(req);
    await enforceRateLimit({ key: `poll:vote:${user.id}`, limit: 60, windowSeconds: 60 });
    const payload = voteSchema.parse(await readJsonBody(req, 128 * 1024));

    const chatDetails = await verifyAccessAndGetChatDetails(payload.messageId, user.id);

    const rules = chatDetails.rules as { count: number; multiple: boolean; allowChange: boolean; expiresAt: string | null } | null;
    const choices = unpackVote(payload.optionIdx);
    if (rules?.expiresAt && Date.parse(rules.expiresAt) <= Date.now()) throw new HttpError(409, "Poll closed");
    if (choices.some(index => index >= (rules?.count ?? 10)) ||
        (payload.optionIdx !== null && payload.optionIdx < 0 && (!rules?.multiple || choices.length < 2))) {
      throw new HttpError(400, "Invalid poll selection");
    }
    if (rules?.allowChange === false) {
      if (payload.optionIdx === null) throw new HttpError(409, "Vote locked");
      // The composite unique constraint arbitrates concurrent votes from two devices.
      const inserted = await prisma.pollVote.createMany({
        data: [{ messageId: payload.messageId, userId: user.id, optionIdx: payload.optionIdx }],
        skipDuplicates: true,
      });
      if (!inserted.count) return applyCors(req, jsonOk(await buildPollResults(payload.messageId, user.id)));
    } else if (payload.optionIdx === null) {
      await prisma.pollVote.deleteMany({
        where: { messageId: payload.messageId, userId: user.id },
      });
    } else {
      await prisma.pollVote.upsert({
        where: {
          messageId_userId: {
            messageId: payload.messageId,
            userId: user.id,
          },
        },
        create: {
          messageId: payload.messageId,
          userId: user.id,
          optionIdx: payload.optionIdx,
        },
        update: {
          optionIdx: payload.optionIdx,
        },
      });
    }

    const summary = summarizePollVotes(payload.messageId, await loadPollVotes(payload.messageId));
    const results = projectPollResults(summary, user.id);

    // Broadcast realtime event to other participants without N+1 queries
    void Promise.allSettled(
      chatDetails.recipients.map(async (recipientId) => {
        try {
          const recipientResults = projectPollResults(summary, recipientId);
          await triggerRealtimeEvent({
            channel: userPrivateChannel(recipientId),
            name: "poll:update",
            data: {
              ...recipientResults,
              chatType: chatDetails.chatType,
              groupLink: chatDetails.groupLink,
            },
          });
        } catch {
          // ignore realtime failures
        }
      })
    );

    const res = jsonOk(results);
    ensureCsrfCookie(req, res);
    return applyCors(req, res);
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}
