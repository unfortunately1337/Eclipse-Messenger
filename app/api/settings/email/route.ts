import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { LOCALE_COOKIE, normalizeLocale } from "@/lib/i18n/locale";
import { withAccountSecurityWrite } from "@/lib/server/account-security-write";
import { invalidateUserCache, requireUserFromRequest } from "@/lib/server/auth";
import { ensureCsrfCookie, verifyCsrf } from "@/lib/server/csrf";
import { sendEmailChangeCode, sendEmailChangedNotice } from "@/lib/server/email";
import { HttpError, applyCors, handleOptions, jsonError, jsonOk } from "@/lib/server/http";
import { generateOtpCode, hashOtpCode } from "@/lib/server/otp";
import { requireConfirmedSessionPassword } from "@/lib/server/password-confirmation";
import { prisma } from "@/lib/server/prisma";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { readJsonBody } from "@/lib/server/request-body";
import { redis } from "@/lib/server/redis";
import { assertSessionCanUseSensitiveSettings } from "@/lib/server/session";
import { decryptTotpSecret, verifyTotpToken } from "@/lib/server/totp";
import { emailSchema } from "@/lib/server/validation";

const CHANGE_TTL_SECONDS = 5 * 60;
const cooldownMs = 7 * 24 * 60 * 60 * 1000;
const cooldownMessage = "Электронную почту можно менять не чаще одного раза в 7 дней.";
const codeSchema = z.string().trim().regex(/^\d{6}$/);
const startSchema = z.object({ email: emailSchema, totpCode: codeSchema.optional() });
const confirmSchema = z.object({ challengeId: z.uuid(), code: codeSchema });
const credentialsSelect = { email: true, emailChangedAt: true, passwordHash: true, twoFactorEnabled: true, twoFactorSecretEnc: true } as const;
type Credentials = { email: string | null; passwordHash: string; twoFactorEnabled: boolean; twoFactorSecretEnc: string | null };
type PendingChange = { id: string; email: string; credentials: string; codeHash: string };

const pendingKey = (userId: string, sessionId: string, id: string) => `settings:email-change:${userId}:${sessionId}:${id}`;
const fingerprint = (user: Credentials) => createHash("sha256")
  .update(JSON.stringify([user.email, user.passwordHash, user.twoFactorEnabled, user.twoFactorSecretEnc])).digest("hex");
const expired = () => new HttpError(409, "Запрос на смену почты истёк. Запросите новый код.");

function nextEmailChangeAt(changedAt?: Date | null) {
  const next = changedAt ? changedAt.getTime() + cooldownMs : 0;
  return next > Date.now() ? new Date(next) : null;
}

function assertEmailChangeAvailable(changedAt?: Date | null) {
  if (nextEmailChangeAt(changedAt)) throw new HttpError(429, cooldownMessage);
}

function respond(req: NextRequest, data: object) {
  const res = jsonOk(data);
  ensureCsrfCookie(req, res);
  return applyCors(req, res);
}

export async function GET(req: NextRequest) {
  try {
    const { user, sessionId } = await requireUserFromRequest(req);
    if (req.nextUrl.searchParams.get("availability") === "1") {
      const { emailChangedAt } = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { emailChangedAt: true } });
      return respond(req, { nextChangeAt: nextEmailChangeAt(emailChangedAt) });
    }
    const [, settings] = await Promise.all([
      requireConfirmedSessionPassword(user.id, sessionId),
      prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { email: true, twoFactorEnabled: true, emailChangedAt: true } }),
    ]);
    return respond(req, { email: settings.email, twoFactorEnabled: settings.twoFactorEnabled, nextChangeAt: nextEmailChangeAt(settings.emailChangedAt) });
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user, sessionId, sessionData } = await requireUserFromRequest(req);
    assertSessionCanUseSensitiveSettings(sessionData);
    const body = startSchema.parse(await readJsonBody(req, 4096));
    const [verifiedHash, account, accountWithEmail] = await Promise.all([
      requireConfirmedSessionPassword(user.id, sessionId),
      prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: credentialsSelect }),
      prisma.user.findFirst({ where: { email: { equals: body.email, mode: "insensitive" } }, select: { id: true } }),
    ]);
    if (account.passwordHash !== verifiedHash) throw expired();
    assertEmailChangeAvailable(account.emailChangedAt);
    if (account.twoFactorEnabled && (!account.twoFactorSecretEnc || !body.totpCode
      || !verifyTotpToken(decryptTotpSecret(account.twoFactorSecretEnc), body.totpCode))) {
      throw new HttpError(401, "Введите действующий код 2FA");
    }
    if (account.email?.toLowerCase() === body.email) throw new HttpError(400, "Введите новый адрес электронной почты");
    if (accountWithEmail) throw new HttpError(409, "Email уже используется");
    await enforceRateLimit({ key: `settings:email-send:${user.id}`, limit: 3, windowSeconds: 600, message: "Слишком много запросов кода, попробуйте позже" });
    await enforceRateLimit({ key: `settings:email-target:${hashOtpCode(body.email)}`, limit: 5, windowSeconds: 600, message: "Слишком много запросов кода, попробуйте позже" });

    const id = randomUUID();
    const code = generateOtpCode();
    const pending: PendingChange = { id, email: body.email, credentials: fingerprint(account), codeHash: hashOtpCode(`${id}:${code}`) };
    await sendEmailChangeCode(body.email, code, normalizeLocale(req.cookies.get(LOCALE_COOKIE)?.value));
    await redis.set(pendingKey(user.id, sessionId, id), JSON.stringify(pending), "EX", CHANGE_TTL_SECONDS);
    return respond(req, { challengeId: id, email: body.email });
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}

export async function PATCH(req: NextRequest) {
  try {
    verifyCsrf(req);
    const { user, sessionId, sessionData } = await requireUserFromRequest(req);
    assertSessionCanUseSensitiveSettings(sessionData);
    const body = confirmSchema.parse(await readJsonBody(req, 4096));
    await enforceRateLimit({ key: `settings:email-confirm:${user.id}`, limit: 8, windowSeconds: 600, message: "Слишком много попыток проверки email" });
    const key = pendingKey(user.id, sessionId, body.challengeId);
    const raw = await redis.get(key);
    if (!raw) throw expired();
    const pending = JSON.parse(raw) as PendingChange;
    if (pending.id !== body.challengeId) throw expired();
    const suppliedHash = hashOtpCode(`${pending.id}:${body.code}`);
    if (!timingSafeEqual(Buffer.from(pending.codeHash, "hex"), Buffer.from(suppliedHash, "hex"))) {
      throw new HttpError(401, "Неверный или истекший код");
    }

    const previousEmail = await withAccountSecurityWrite(user.id, sessionId, async tx => {
      const account = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: credentialsSelect });
      assertEmailChangeAvailable(account.emailChangedAt);
      if (fingerprint(account) !== pending.credentials || !(await redis.compareAndDelete(key, raw))) throw expired();
      await tx.user.update({ where: { id: user.id }, data: { email: pending.email, verified: true, emailChangedAt: new Date() } });
      return account.email;
    }, true);
    invalidateUserCache(user.id);
    if (previousEmail) {
      const locale = normalizeLocale(req.cookies.get(LOCALE_COOKIE)?.value);
      after(async () => { await sendEmailChangedNotice(previousEmail, locale); });
    }
    return respond(req, { email: pending.email });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return applyCors(req, jsonError(new HttpError(409, "Email уже используется")));
    }
    return applyCors(req, jsonError(error));
  }
}

export function OPTIONS(req: NextRequest) {
  return handleOptions(req);
}
