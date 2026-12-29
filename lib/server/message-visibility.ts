import { Prisma } from "@prisma/client";

type Chat = "direct" | "saved" | "group" | "channel" | "eclipse";

// Filter in SQL before ORDER BY / LIMIT. A page of hidden rows must not end
// pagination, and their bodies must never be copied into a list preview.
export function visibleMessageSql(userId: string, type: Chat, messageId: Prisma.Sql) {
  return Prisma.sql`AND NOT EXISTS (
    SELECT 1 FROM "HiddenChatMessage" hidden
    WHERE hidden."userId" = ${userId} AND hidden."chatType" = ${type}
      AND hidden."messageId" = ${messageId}
  )`;
}
