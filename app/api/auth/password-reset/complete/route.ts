import { readJsonBody } from "@/lib/server/request-body";
import argon2 from "argon2";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ensureCsrfCookie, verifyCsrf } from "@/lib/server/csrf";
import { HttpError, applyCors, handleOptions, jsonError, jsonOk } from "@/lib/server/http";
import { withAccountSecurityWrite } from "@/lib/server/account-security-write";
import { getAccountLoginRestriction } from "@/lib/server/account-security";
import { invalidateUserCache } from "@/lib/server/auth";
import { clearPasswordResetCookie, consumePasswordReset, getPasswordResetToken } from "@/lib/server/password-reset";
import { passwordSchema } from "@/lib/server/validation";
import { destroySessionById, getSessionFromRequest, listSessionsForUser } from "@/lib/server/session";

const schema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string().min(1).max(128),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Пароли не совпадают",
    path: ["confirmPassword"],
  });

export async function POST(req: NextRequest) {
  try {
    verifyCsrf(req);
    const body = schema.parse(await readJsonBody(req));
    const token = getPasswordResetToken(req);
    if (!token) {
      throw new HttpError(401, "Сессия сброса пароля истекла");
    }

    const pending = await consumePasswordReset(token);
    if (!pending) {
      throw new HttpError(401, "Сессия сброса пароля истекла");
    }

    const passwordHash = await argon2.hash(body.password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const current = await getSessionFromRequest(req);
    const currentId = current?.data.userId === pending.userId ? current.sessionId : null;
    const preserve = await withAccountSecurityWrite(pending.userId, currentId, async tx => {
      const lock = await getAccountLoginRestriction(pending.userId);
      const account = await tx.user.updateMany({ where: { id: pending.userId, email: pending.email }, data: { passwordHash } });
      if (account.count !== 1) throw new HttpError(401, "Сессия сброса пароля истекла");
      const keep = lock?.ownerSessionId === currentId && currentId !== null;
      const sessions = await listSessionsForUser(pending.userId);
      await Promise.all(sessions.filter(item => !keep || item.sessionId !== currentId).map(item => destroySessionById(item.sessionId)));
      return keep;
    }, true);
    invalidateUserCache(pending.userId);
    const res = jsonOk({ redirectTo: preserve ? "/app" : "/login" });
    ensureCsrfCookie(req, res);
    clearPasswordResetCookie(res);
    return applyCors(req, res);
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}

export function OPTIONS(req: NextRequest) {
  return handleOptions(req);
}
