"use client";
import { BOT_DOCUMENTATION_URL } from "@/lib/bot-management";
import { localizeSystemText, translate as t } from "@/lib/i18n/translate";
import { useLanguage, useTranslation } from "@/components/LocaleProvider";


import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { MessageBubbleTail } from "./components/common/MessageBubbles";
import { VscVerifiedFilled } from "react-icons/vsc";
import { GiNestedEclipses } from "react-icons/gi";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/client/http";
import type { EclipseMessageAction, EclipseSystemPayload } from "@/lib/eclipse-system";
import { ECLIPSE_LIST_STATUS } from "@/lib/eclipse-system";
import { cn } from "@/lib/utils";
import { formatGroupCallDuration } from "@/lib/call-history";
import ImportPackCard from "@/components/ImportPackCard";
import TelegramImportConnect from "@/components/TelegramImportConnect";
import { BotInlineActions, BOT_INLINE_ACTION_CLASS_NAME } from "@/components/BotInlineActions";
import { appToast } from "@/lib/client/app-toast";

export const ECLIPSE_INLINE_ACTION_CLASS_NAME = BOT_INLINE_ACTION_CLASS_NAME;

export function VerifiedBadge({ className, kind = "user", size = 18 }: { className?: string; kind?: "user" | "bot" | "group" | "channel"; showDetails?: boolean; size?: number }) {
  const t = useTranslation();
  const label = kind === "bot" ? t("Подтверждённый бот") : kind === "group" ? t("Подтверждённая группа") : kind === "channel" ? t("Подтверждённый канал") : t("Подтверждённый аккаунт");
  return <span data-verification-badge style={{ width: size, height: size }} role="img" aria-label={label} className={cn("relative isolate inline-flex shrink-0 items-center justify-center", className)}>
    <span data-verification-core style={{ width: size * .625, height: size * .625 }} className="absolute rounded-full" />
    <VscVerifiedFilled className="relative z-[1]" size={size} aria-hidden />
  </span>;
}

export function EclipseBotAvatar({ className = "h-10 w-10" }: { className?: string }) {
  const t = useTranslation();
  return (
    <div data-on-color
      className={cn(
        "grid place-items-center rounded-full bg-black text-white overflow-hidden shrink-0",
        className,
      )}
    >
      <GiNestedEclipses
        className="h-[70%] w-[70%] text-white"
        aria-hidden
      />
    </div>
  );
}

export function EclipseChatListStatus() {
  const t = useTranslation();
  return <span className="truncate text-[12px] text-zinc-500 dark:text-zinc-400">{t(ECLIPSE_LIST_STATUS)}</span>;
}

export function EclipseVerifiedTitle({ title, className, showDetails = false }: { title: string; className?: string; showDetails?: boolean }) {
  const t = useTranslation();
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", className)}>
      <span className="truncate">{title}</span>
      <VerifiedBadge kind="bot" showDetails={showDetails} />
    </span>
  );
}

function EclipseActionButton({
  action,
  messageId,
  disabled,
}: {
  action: EclipseMessageAction;
  messageId: string;
  disabled?: boolean;
}) {
  const t = useTranslation();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={async (event) => {
        event.stopPropagation();
        if (busy) return;
        setBusy(true);
        try {
          const result = await apiRequest<{ redirectTo?: string }>("/api/eclipse/actions", {
            method: "POST",
            body: JSON.stringify({ messageId, actionId: action.id }),
          });
          if (result.redirectTo) {
            router.push(result.redirectTo);
          }
          if (action.action.startsWith("terminate")) { appToast.success(t("Сессия завершена")); window.dispatchEvent(new Event("eclipse:sessions-changed")); }
        } catch (error) { appToast.error(t(error instanceof Error ? error.message : "Действие недоступно")); }
        finally { setBusy(false); }
      }}
      className={ECLIPSE_INLINE_ACTION_CLASS_NAME}
    >
      {t(action.label ?? "")}
    </button>
  );
}

export function EclipseSystemMessageBubble({
  messageId,
  payload,
  timeText,
  createdAt,
  isMine = payload.botRole === "user",
  hasTail = true,
  bubbleShapeClass,
  bubbleClassName,
  mineGradientStyle,
  serviceStyle,
}: {
  messageId: string;
  payload: EclipseSystemPayload;
  timeText: string;
  createdAt?: string;
  isMine?: boolean;
  hasTail?: boolean;
  bubbleShapeClass?: string;
  bubbleClassName?: string;
  mineGradientStyle?: CSSProperties;
  serviceStyle?: CSSProperties;
}) {
  const t = useTranslation();
  const { locale } = useLanguage();
  const [isExpired, setIsExpired] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  useEffect(() => {
    if (!createdAt) return;
    const createdTime = new Date(createdAt).getTime();
    const expireTime = createdTime + 10 * 60 * 60 * 1000;
    const timeLeft = expireTime - Date.now();

    if (timeLeft <= 0) {
      setIsExpired(true);
      return;
    }

    const timer = setTimeout(() => {
      setIsExpired(true);
    }, timeLeft);

    return () => clearTimeout(timer);
  }, [createdAt]);

  const messageTitle = payload.eventType === "bot_management" && payload.botRole === "assistant"
    && payload.title === "Eclipse API" && payload.body === "Выберите раздел в меню."
    ? "Eclipse" : payload.title;

  const visibleActions = payload.eventType === "new_login"
    ? (payload.actions?.filter(action => ["terminate_session", "terminate_sessions", "terminate_other_sessions"].includes(action.action)).slice(0, 1).map(action => ({ ...action, label: "Завершить сессию" })) ?? [])
    : isExpired
    ? []
    : (payload.actions?.filter((action) => action.action !== "not_me") ?? []);

  if (["community_created", "service"].includes(payload.eventType) && !payload.body && !visibleActions.length && !payload.botToken) {
    return (
      <span
        className="chat-service-pill"
        style={serviceStyle}
      >
        {t(payload.title)}
        {payload.metadata?.groupCallEnded && <> · {formatGroupCallDuration(payload.metadata.groupCallEnded.durationSeconds, locale)}</>}
      </span>
    );
  }

  const renderImporterBody = (body: ReactNode, { showTime = true } = {}) => (
        <div data-importer-message-body data-system-message-bubble className={cn("relative px-3 py-2 border-0", bubbleShapeClass ?? (isMine ? "rounded-[16px] rounded-br-none" : "rounded-[16px] rounded-bl-none"), bubbleClassName ?? (isMine ? "bg-white text-zinc-950" : "bg-[#212121] text-zinc-50"))} style={isMine ? mineGradientStyle : undefined}>
          <MessageBubbleTail isMine={isMine} hasTail={hasTail} mineGradientStyle={mineGradientStyle} />
          <div className="relative z-[2]">{body}{showTime && <span data-importer-message-time className="absolute bottom-[2px] right-0 text-[11px] leading-none opacity-75 select-none">{timeText}</span>}</div>
        </div>
      );
  if (payload.metadata?.telegramImportConnect || payload.metadata?.packImport) return (
    <div className="min-w-0 max-w-[86%] sm:max-w-[82%] md:max-w-[60%] xl:max-w-[56%] flex flex-col items-stretch">
      {payload.metadata.telegramImportConnect ? <TelegramImportConnect actionClassName={ECLIPSE_INLINE_ACTION_CLASS_NAME} renderBody={renderImporterBody} /> : <ImportPackCard value={payload.metadata.packImport!} messageId={messageId} actionClassName={ECLIPSE_INLINE_ACTION_CLASS_NAME} renderBody={renderImporterBody} />}
    </div>
  );

  return (
    <div className="min-w-0 max-w-[86%] sm:max-w-[82%] md:max-w-[60%] xl:max-w-[56%] flex flex-col items-stretch">
      <div data-system-message-bubble className={cn("relative px-3 py-2 border-0", bubbleShapeClass ?? (isMine ? "rounded-[16px] rounded-br-none" : "rounded-[16px] rounded-bl-none"), bubbleClassName ?? (isMine ? "bg-white text-zinc-950 shadow-[0_1px_2px_rgba(0,0,0,0.18)]" : "bg-[#212121] text-zinc-50 shadow-[0_1px_2px_rgba(0,0,0,0.24)]"))} style={isMine ? mineGradientStyle : undefined}>
        <MessageBubbleTail isMine={isMine} hasTail={hasTail} mineGradientStyle={mineGradientStyle} />
        <div className="relative z-[2]">
          {!payload.metadata?.importerNotice && payload.title && <div className="text-[14.5px] font-semibold leading-snug">{payload.botRole === "user" ? messageTitle : localizeSystemText(messageTitle ?? "")}{!payload.body && <span className="inline-block w-11" aria-hidden />}</div>}
          {!payload.metadata?.packImport && !payload.metadata?.telegramImportConnect && payload.body && (
            <div className={cn("whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[15px] font-normal leading-[1.4]", payload.title && !payload.metadata?.importerNotice && "mt-1")}>
              <span>{payload.metadata?.botDocumentation && payload.botRole === "assistant" ? <>
                {t("Документация по созданию и подключению ботов доступна {0}.").split("{0}").map((part, index) => index === 0 ? part : <Fragment key={index}>
                  <a href={BOT_DOCUMENTATION_URL} target="_blank" rel="noopener noreferrer" onClick={event => event.stopPropagation()}
                    className="cursor-pointer text-inherit underline decoration-current/50 decoration-1 underline-offset-[3px] transition-colors hover:decoration-current">{t("здесь")}</a>{part}
                </Fragment>)}
              </> : payload.botRole === "user" ? payload.body : localizeSystemText(payload.body)}</span><span className="inline-block w-11" aria-hidden />
            </div>
          )}
          <span className="absolute bottom-[2px] right-0 text-[11px] leading-none opacity-75 select-none">{timeText}</span>
        </div>
      </div>
      {payload.botToken || visibleActions.length > 0 ? (
        <BotInlineActions>
          {payload.botToken && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                if (!navigator.clipboard?.writeText) { setCopyError(true); return; }
                void navigator.clipboard.writeText(payload.botToken!).then(() => { setCopied(true); setCopyError(false); }).catch(() => setCopyError(true));
              }}
              className={ECLIPSE_INLINE_ACTION_CLASS_NAME}
            >
              {copyError ? t("Не удалось скопировать — выделите токен в сообщении") : copied ? t("Токен скопирован") : t("Скопировать токен")}
            </button>
          )}
          {visibleActions.map((action) => (
            <EclipseActionButton key={action.id} action={action} messageId={messageId} />
          ))}
        </BotInlineActions>
      ) : null}
    </div>
  );
}
