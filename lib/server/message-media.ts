import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./prisma";

type Kind = "direct" | "saved" | "group" | "channel";
export const messageMediaIdsSchema = z.array(z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)).max(64).optional();

// Called only for a confirmed insert, before publishing it. Both message
// backends use the same PostgreSQL database. Never associate by URL alone.
export async function linkMessageMedia(kind: Kind, scope: string, sender: string, id: string, ids?: string[]) {
  if (!ids?.length) return;
  const assetScope = kind === "direct" ? "conversation" : kind;
  const assetScopeId = kind === "saved" ? sender : scope;
  const grant = kind === "direct" || kind === "saved" ? "message:private" : "message:" + kind;
  const target = kind === "group"
    ? Prisma.sql`SELECT id FROM "GroupMessage" WHERE "groupId" = ${scope} AND "senderId" = ${sender}`
    : kind === "channel"
      ? Prisma.sql`SELECT id FROM "ChannelPost" WHERE "channelId" = ${scope} AND "authorId" = ${sender}`
      : Prisma.sql`SELECT id FROM "Message" WHERE "conversationId" = ${scope} AND "senderId" = ${sender}`;

  await prisma.$executeRaw`
    WITH target AS MATERIALIZED (${target} AND id = ${id} FOR KEY SHARE),
    uploads AS MATERIALIZED (
      SELECT a.id FROM "MediaAsset" a WHERE a.id = ANY(${ids}::text[])
        AND a."ownerId" = ${sender} AND a."scopeType" = ${assetScope} AND a."scopeId" = ${assetScopeId}
        AND a."clientEncrypted" AND a.status = 'ready' AND EXISTS (SELECT 1 FROM target)
      ORDER BY a.id FOR UPDATE
    )
    INSERT INTO "MediaAssetAccess" ("mediaAssetId", "scopeType", "scopeId")
    SELECT uploads.id, ${grant}, target.id FROM uploads CROSS JOIN target
    ON CONFLICT DO NOTHING
  `;
}

// A file may occur in multiple messages. Retain access only as long as at
// least one of them is visible to this reader. Unlinked legacy uploads retain
// their original chat-level access check.
export async function hasVisibleMediaMessage(assetId: string, scopeType: string, userId: string) {
  const kind = scopeType === "conversation" ? "direct" : scopeType;
  const grant = kind === "direct" || kind === "saved" ? "message:private" : "message:" + kind;
  const [result] = await prisma.$queryRaw<{ visible: boolean }[]>`
    SELECT (a.status = 'ready' AND
      (count(g."scopeId") = 0 OR count(g."scopeId") > count(h.id))) AS visible
    FROM "MediaAsset" a LEFT JOIN "MediaAssetAccess" g
      ON g."mediaAssetId" = a.id AND g."scopeType" = ${grant}
    LEFT JOIN "HiddenChatMessage" h ON h."userId" = ${userId}
      AND h."chatType" = ${kind} AND h."messageId" = g."scopeId"
    WHERE a.id = ${assetId} GROUP BY a.status
  `;
  return result?.visible === true;
}
