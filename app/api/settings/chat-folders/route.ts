import type { NextRequest } from "next/server";
import { z } from "zod";
import { folderTypes, validFolderName, type ChatFolder } from "@/lib/chat-folders";
import { requireUserFromRequest } from "@/lib/server/auth";
import { verifyCsrf } from "@/lib/server/csrf";
import { applyCors, handleOptions, HttpError, jsonError, jsonOk } from "@/lib/server/http";
import { prisma } from "@/lib/server/prisma";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { readJsonBody } from "@/lib/server/request-body";

const unique = (values: string[]) => new Set(values).size === values.length;
const keys = z.array(z.string().min(1).max(200)).max(500).refine(unique);
const folder = z.strictObject({
  id: z.string().uuid(), name: z.string().trim().max(960).refine(validFolderName),
  types: z.array(z.enum(folderTypes)).max(folderTypes.length).refine(unique),
  include: keys, exclude: keys, skipMuted: z.boolean(), skipRead: z.boolean(),
}).refine(f => f.types.length + f.include.length > 0 && !f.include.some(k => f.exclude.includes(k)));
const schema = z.strictObject({
  owner: z.string(), version: z.number().int().nonnegative(),
  folders: z.array(folder).max(30).refine(f => unique(f.map(item => item.id))),
});

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireUserFromRequest(req);
    const [row] = await prisma.$queryRaw<{ version: number; folders: ChatFolder[] }[]>
      `SELECT "version", "folders" FROM "ChatFolderSettings" WHERE "userId" = ${user.id}`;
    return applyCors(req, jsonOk({ owner: user.id, version: row?.version ?? 0, folders: row?.folders ?? [] }));
  } catch (error) { return applyCors(req, jsonError(error)); }
}

export async function PUT(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user } = await requireUserFromRequest(req);
    await enforceRateLimit({ key: "folders:" + user.id, limit: 60, windowSeconds: 60 });
    const data = schema.parse(await readJsonBody(req, 512 * 1024));
    if (user.id !== data.owner) throw new HttpError(409, "Account changed");
    const payload = JSON.stringify(data.folders);
    const changed = data.version === 0
      ? await prisma.$executeRaw`INSERT INTO "ChatFolderSettings" ("userId", "folders")
          VALUES (${user.id}, ${payload}::jsonb) ON CONFLICT DO NOTHING`
      : await prisma.$executeRaw`UPDATE "ChatFolderSettings" SET "folders" = ${payload}::jsonb, "version" = "version" + 1
          WHERE "userId" = ${user.id} AND "version" = ${data.version}`;
    if (!changed) throw new HttpError(409, "Folders changed");
    return applyCors(req, jsonOk({ ...data, version: data.version + 1 }));
  } catch (error) { return applyCors(req, jsonError(error)); }
}

export function OPTIONS(req: NextRequest) { return handleOptions(req); }
