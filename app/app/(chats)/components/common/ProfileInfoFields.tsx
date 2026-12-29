"use client";

import { PiQrCode } from "react-icons/pi";
import { useTranslation } from "@/components/LocaleProvider";
import { showAppToast } from "@/lib/client/app-toast";

async function copyField(value: string, copied: string, failed: string) {
  try {
    await navigator.clipboard.writeText(value);
    showAppToast({ title: copied, type: "success", icon: "copy" });
  } catch {
    showAppToast({ title: failed, type: "error" });
  }
}

export function ProfileUsernameAliases({ aliases, onSelect, buttonClassName = "profile-info-accent", readOnly = false }: {
  aliases: readonly string[];
  onSelect?: (alias: string) => void;
  buttonClassName?: string;
  readOnly?: boolean;
}) {
  return (
    <span>
      {aliases.map((alias, index) => (
        <span key={alias}>
          {index > 0 && ", "}
          {readOnly ? <span className={buttonClassName}>@{alias.trim().replace(/^@+/, "")}</span> : <button
            type="button"
            className={`max-w-full cursor-pointer whitespace-normal [overflow-wrap:anywhere] ${buttonClassName}`}
            onClick={() => onSelect?.(alias)}
          >
            @{alias.trim().replace(/^@+/, "")}
          </button>}
        </span>
      ))}
    </span>
  );
}

export function ProfileUsernameField({
  link,
  secondaryLinks = [],
  onSelectSecondary,
  onOpenQr,
  preloadQr,
  copyAsLink = false,
  readOnly = false,
}: {
  link: string;
  secondaryLinks?: readonly string[] | null;
  onSelectSecondary?: (link: string) => void;
  onOpenQr?: () => void;
  preloadQr?: () => void;
  copyAsLink?: boolean;
  readOnly?: boolean;
}) {
  const t = useTranslation();
  const username = link.trim().replace(/^@+/, "");
  const aliases = (secondaryLinks ?? []).filter((alias) => {
    const name = alias.trim().replace(/^@+/, "");
    return name && name.toLowerCase() !== username.toLowerCase();
  });
  if (!username) return null;
  const label = copyAsLink ? "Уникальное имя" : aliases.length ? "Имена пользователя" : "Имя пользователя";
  const content = <>
    <span className="profile-info-label">{t(label)}</span>
    <span className="profile-info-accent">@{username}</span>
  </>;

  return (
    <div className="profile-info-field profile-info-username">
      <div className="flex items-center gap-3">
        {readOnly ? <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">{content}</div> : <button
          type="button"
          className="profile-info-copy min-w-0 flex-1"
          onClick={() => void copyField(
            `@${username}`,
            t(copyAsLink ? "Ссылка скопирована" : "Уникальное имя скопировано"),
            t(copyAsLink ? "Не удалось скопировать ссылку" : "Не удалось скопировать"),
          )}
        >
          {content}
        </button>}
        {!readOnly && onOpenQr && (
          <button
            type="button"
            className="profile-info-qr profile-info-accent"
            aria-label={t("QR-код")}
            onClick={onOpenQr}
            onPointerEnter={preloadQr}
            onFocus={preloadQr}
          >
            <PiQrCode size={20} />
          </button>
        )}
      </div>
      {aliases.length > 0 && (
        <div className="profile-info-aliases">
          {t("а также")}{" "}
          <ProfileUsernameAliases aliases={aliases} onSelect={onSelectSecondary} readOnly={readOnly} />
        </div>
      )}
    </div>
  );
}

export function ProfileDescriptionField({
  description,
  about = false,
  translate = false,
  readOnly = false,
}: {
  description?: string | null;
  about?: boolean;
  translate?: boolean;
  readOnly?: boolean;
}) {
  const t = useTranslation();
  const text = description?.trim();
  if (!text) return null;
  const content = <>
    <span className="profile-info-label">{t(about ? "О себе" : "Описание")}</span>
    <span className="profile-info-description">{translate ? t(text) : text}</span>
  </>;
  if (readOnly) return <div className="profile-info-field" style={{ display: "block", overflowWrap: "anywhere" }}>{content}</div>;

  return (
    <button
      type="button"
      className="profile-info-field profile-info-copy"
      onClick={() => void copyField(text, t("Описание скопировано"), t("Не удалось скопировать описание"))}
    >
      {content}
    </button>
  );
}
