import nodemailer from "nodemailer";
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { HttpError } from "@/lib/server/http";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/locale";

const SMTP_HOST = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
const SMTP_PORT = Number(process.env.SMTP_PORT ?? 587);
const SMTP_SECURE =
  process.env.SMTP_SECURE?.toLowerCase() === "true" || SMTP_PORT === 465;
const SMTP_USER = process.env.SMTP_USER?.trim();
const SMTP_PASSWORD = process.env.SMTP_PASSWORD?.trim();
const SMTP_DEBUG = process.env.SMTP_DEBUG?.toLowerCase() === "true";
const SMTP_USE_SES =
  process.env.SMTP_USE_SES?.toLowerCase() === "true" || SMTP_PORT === 443;
const EMAIL_SEND_TIMEOUT_MS = 8_000;

function getSenderAddress(): string {
  const rawFrom = (process.env.SMTP_FROM?.trim() || SMTP_USER || "").trim();
  if (!rawFrom) {
    return "Eclipse";
  }
  const match = rawFrom.match(/<([^>]+)>/);
  const email = match ? match[1].trim() : rawFrom;
  return `Eclipse <${email}>`;
}

function buildAccountEmailText(message: string, locale: Locale, closingNote?: string) {
  const t = (source: string) => translate(source, undefined, locale);
  const signature = `${t("С уважением,")}\n${t("Команда Eclipse")}`;
  return closingNote ? `${message}\n\n${t(closingNote)}\n\n${signature}` : `${message}\n\n${signature}`;
}

function buildCodeEmailText(code: string, description: string, locale: Locale) {
  const label = translate("Ваш код", undefined, locale);
  const message = `${label}: ${code}. ${translate(description, undefined, locale)}`;
  return buildAccountEmailText(message, locale, "Если вы не запрашивали этот код, просто проигнорируйте данное письмо.");
}

export function buildLoginCodeEmailText(code: string, locale: Locale = "en") {
  return buildCodeEmailText(
    code,
    "Этот код нужен для того, чтобы подтвердить, что вы являетесь владельцем этого адреса электронной почты в Eclipse. Не сообщайте его никому.",
    locale,
  );
}

export function buildPasswordResetCodeEmailText(code: string, locale: Locale = "en") {
  return buildCodeEmailText(
    code,
    "Этот код нужен для сброса пароля от вашего аккаунта в Eclipse. Не сообщайте его никому.",
    locale,
  );
}

export function buildEmailChangeCodeText(code: string, locale: Locale) {
  return buildCodeEmailText(code, "Этот код подтверждает смену электронной почты в Eclipse. Не сообщайте его никому.", locale);
}

let cachedTransporter: ReturnType<typeof nodemailer.createTransport> | null = null;
let cachedSesClient: SESv2Client | null = null;

function getTransporter() {
  if (cachedTransporter) {
    return cachedTransporter;
  }

  if (!SMTP_USER) {
    throw new HttpError(500, "SMTP_USER не настроен");
  }

  if (!SMTP_PASSWORD) {
    throw new HttpError(500, "SMTP_PASSWORD не настроен");
  }

  cachedTransporter = nodemailer.createTransport({
    pool: true,
    maxConnections: 5,
    maxMessages: 100,
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_SECURE,
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASSWORD,
    },
    requireTLS: !SMTP_SECURE,
    tls: {
      servername: SMTP_HOST,
    },
    logger: SMTP_DEBUG,
    debug: SMTP_DEBUG,
    connectionTimeout: EMAIL_SEND_TIMEOUT_MS,
    greetingTimeout: EMAIL_SEND_TIMEOUT_MS,
    socketTimeout: EMAIL_SEND_TIMEOUT_MS,
  });

  return cachedTransporter;
}

function getSesClient() {
  if (cachedSesClient) {
    return cachedSesClient;
  }

  if (!SMTP_USER) {
    throw new HttpError(500, "SMTP_USER (Access Key ID) не настроен");
  }
  if (!SMTP_PASSWORD) {
    throw new HttpError(500, "SMTP_PASSWORD (Secret Access Key) не настроен");
  }
  const region = process.env.SMTP_REGION || "us-east-1";
  const endpoint = process.env.SMTP_SES_ENDPOINT || "https://postbox.cloud.yandex.net";
  cachedSesClient = new SESv2Client({
    region,
    endpoint,
    credentials: {
      accessKeyId: SMTP_USER,
      secretAccessKey: SMTP_PASSWORD,
    },
  });
  return cachedSesClient;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, message: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new HttpError(504, message)), ms); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function sendEmail(params: { to: string; subject: string; text: string }) {
  const sender = getSenderAddress();
  if (SMTP_USE_SES) {
    const sesClient = getSesClient();

    const command = new SendEmailCommand({
      FromEmailAddress: sender,
      Destination: {
        ToAddresses: [params.to],
      },
      Content: {
        Simple: {
          Subject: {
            Data: params.subject,
            Charset: "UTF-8",
          },
          Body: {
            Text: {
              Data: params.text,
              Charset: "UTF-8",
            },
          },
        },
      },
    });

    try {
      await sesClient.send(command, { abortSignal: AbortSignal.timeout(EMAIL_SEND_TIMEOUT_MS) });
    } catch (sesError: unknown) {
      const err = sesError as Record<string, unknown>;
      console.error("[SES ERROR] Yandex Postbox send failed:", {
        name: err?.name,
        message: err?.message,
        code: err?.Code,
        httpStatus: (err?.$metadata as Record<string, unknown>)?.httpStatusCode,
        requestId: (err?.$metadata as Record<string, unknown>)?.requestId,
        raw: String(sesError),
      });
      throw sesError;
    }
  } else {
    const transporter = getTransporter();

    // Once a send has started, a disconnect or timeout can leave its delivery status unknown.
    await withTimeout(
      transporter.sendMail({
        from: sender,
        to: params.to,
        subject: params.subject,
        text: params.text,
      }),
      EMAIL_SEND_TIMEOUT_MS,
      "SMTP send timeout",
    );
  }
}

async function sendCodeEmail(to: string, subject: string, text: string) {
  try {
    await sendEmail({ to, subject, text });
  } catch {
    throw new HttpError(502, "Не удалось отправить email");
  }
}

export function sendLoginCodeEmail(to: string, code: string, locale: Locale = "en") {
  return sendCodeEmail(to, translate("Код подтверждения - {0}", { 0: code }, locale), buildLoginCodeEmailText(code, locale));
}

export function sendPasswordResetCodeEmail(to: string, code: string, locale: Locale = "en") {
  return sendCodeEmail(to, translate("Сброс пароля - {0}", { 0: code }, locale), buildPasswordResetCodeEmailText(code, locale));
}

export function sendEmailChangeCode(to: string, code: string, locale: Locale) {
  return sendCodeEmail(to, translate("Подтверждение новой почты", undefined, locale), buildEmailChangeCodeText(code, locale));
}

export async function sendEmailChangedNotice(to: string, locale: Locale): Promise<boolean> {
  const subject = translate("Почта аккаунта изменена", undefined, locale);
  const message = translate("Адрес входа в ваш аккаунт Eclipse был изменён. Если это сделали не вы, обратитесь в поддержку Eclipse.", undefined, locale);
  try {
    await sendEmail({ to, subject, text: buildAccountEmailText(message, locale) });
    return true;
  } catch {
    console.warn("[EMAIL] Could not send email-change notice");
    return false;
  }
}
