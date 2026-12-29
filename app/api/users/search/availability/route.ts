import { NextRequest } from "next/server";
import { requireUserFromRequest } from "@/lib/server/auth";
import { HttpError, applyCors, handleOptions, jsonError, jsonOk } from "@/lib/server/http";
import { prisma } from "@/lib/server/prisma";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireUserFromRequest(req);
    const targets = req.nextUrl.searchParams.getAll("target");
    if (targets.length > 100 || targets.some(target => !/^(?:bot|group|channel):[\w-]{1,64}$/.test(target))) {
      throw new HttpError(400, "Некорректный список чатов");
    }

    const botIds: string[] = [];
    const groupIds: string[] = [];
    const channelIds: string[] = [];
    for (const target of targets) {
      const [kind, id] = target.split(":");
      if (kind === "bot") botIds.push(id);
      if (kind === "group") groupIds.push(id);
      if (kind === "channel") channelIds.push(id);
    }

    const select = { id: true } as const;
    const [bots, groups, channels] = await Promise.all([
      botIds.length ? prisma.user.findMany({ where: { id: { in: botIds }, isBot: true }, select }) : [],
      groupIds.length ? prisma.group.findMany({
        where: { id: { in: groupIds }, OR: [{ isPublic: true }, { members: { some: { userId: user.id } } }] },
        select,
      }) : [],
      channelIds.length ? prisma.channel.findMany({
        where: { id: { in: channelIds }, OR: [{ isPublic: true }, { subscribers: { some: { userId: user.id } } }] },
        select,
      }) : [],
    ]);

    const available = new Set([
      ...bots.map(bot => `bot:${bot.id}`),
      ...groups.map(group => `group:${group.id}`),
      ...channels.map(channel => `channel:${channel.id}`),
    ]);
    return applyCors(req, jsonOk({ unavailable: targets.filter(target => !available.has(target)) }, {
      headers: { "Cache-Control": "private, no-store" },
    }));
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}

export function OPTIONS(req: NextRequest) {
  return handleOptions(req);
}
