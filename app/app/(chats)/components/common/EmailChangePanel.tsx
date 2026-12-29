"use client";

import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { useReducedMotion } from "framer-motion";
import { AuthOtp } from "@/components/auth/auth-ui";
import { useTranslation } from "@/components/LocaleProvider";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { showAppToast } from "@/lib/client/app-toast";
import { apiRequest, ApiRequestError } from "@/lib/client/http";
import { dateLocale } from "@/lib/i18n/translate";
import { LottieSticker } from "./LottieSticker";
import { SettingsPasswordChallenge } from "./SettingsPasswordChallenge";

const path = "/api/settings/email";
const settingsTimeoutMs = 8_000;
const updateTimeoutMs = 12_000;
const passwordExpiredMessage = "Подтвердите текущий пароль ещё раз";
const fieldWrapClass = "rounded-[18px] border border-white/[0.08] bg-transparent px-4 py-3.5 transition-all focus-within:border-[var(--ui-accent-solid,#38bdf8)]";
const fieldInputClass = "w-full bg-transparent text-[15px] font-normal text-white outline-none placeholder:text-zinc-500";
const actionClass = "h-11 w-full rounded-full bg-[var(--ui-accent-solid,#8052d9)] text-[color:var(--ui-accent-contrast,#fff)] hover:bg-[var(--ui-accent-solid,#8052d9)] hover:brightness-110";
type Availability = { nextChangeAt: string | null };
type Settings = Availability & { email: string | null; twoFactorEnabled: boolean };
type Challenge = { email: string; challengeId: string };
type Result = { email: string };

export function maskSettingsEmail(email?: string | null): string {
  const at = email?.lastIndexOf("@") ?? -1;
  return email && at > 0 ? `${email[0]}***${email.slice(at)}` : "";
}

export function EmailChangePanel({
  onChanged,
  passwordVerified,
  onPasswordVerified,
  onPasswordExpired,
}: {
  onChanged: (email: string) => void;
  passwordVerified?: boolean;
  onPasswordVerified?: () => void;
  onPasswordExpired?: () => void;
}) {
  const t = useTranslation();
  const [localVerified, setLocalVerified] = useState(false);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const verified = passwordVerified ?? localVerified;
  const verify = useCallback(() => {
    if (onPasswordVerified) onPasswordVerified();
    else setLocalVerified(true);
  }, [onPasswordVerified]);
  const lock = useCallback(() => {
    if (onPasswordExpired) onPasswordExpired();
    else setLocalVerified(false);
  }, [onPasswordExpired]);
  useEffect(() => {
    if (verified) return;
    const abort = new AbortController();
    apiRequest<Availability>(`${path}?availability=1`, { signal: abort.signal, timeoutMs: settingsTimeoutMs })
      .then(data => { if (!abort.signal.aborted) setAvailability(data); })
      .catch(() => { /* The authenticated settings request and mutations recheck the cooldown. */ });
    return () => abort.abort();
  }, [verified]);

  if (!verified) {
    if (availability?.nextChangeAt) return <EmailChangeCooldown nextChangeAt={availability.nextChangeAt} />;
    return <div className="flex min-h-[calc(100vh-140px)] flex-col justify-center p-4 pb-8">
      <SettingsPasswordChallenge
        description={t("Для смены электронной почты подтвердите ваш текущий пароль")}
        onVerified={verify}
      />
    </div>;
  }
  return <VerifiedEmailChange onChanged={onChanged} onPasswordExpired={lock} />;
}

function EmailChangeCooldown({ nextChangeAt }: { nextChangeAt: string }) {
  const t = useTranslation();
  const date = new Intl.DateTimeFormat(dateLocale(), { dateStyle: "long", timeStyle: "short" }).format(new Date(nextChangeAt));
  return <div className="p-4">
    <div role="status" className="space-y-1.5 rounded-[20px] bg-[#eeebf5] px-4 py-4 text-sm text-[#292333]">
      <p className="font-semibold">{t("Электронную почту можно менять не чаще одного раза в 7 дней.")}</p>
      <p>{t("Следующая смена доступна {0}.", { 0: date })}</p>
    </div>
  </div>;
}

function passwordConfirmationExpired(cause: unknown) {
  return cause instanceof ApiRequestError && cause.status === 403 && cause.message === passwordExpiredMessage;
}

function VerifiedEmailChange({ onChanged, onPasswordExpired }: { onChanged: (email: string) => void; onPasswordExpired: () => void }) {
  const t = useTranslation();
  const reducedMotion = useReducedMotion();
  const codeInputId = useId();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [email, setEmail] = useState("");
  const [totp, setTotp] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const sendingCode = busy && !challenge;
  const codeEmail = challenge?.email ?? (sendingCode ? email.trim() : null);

  useEffect(() => {
    const abort = new AbortController();
    apiRequest<Settings>(path, { signal: abort.signal, timeoutMs: settingsTimeoutMs })
      .then(data => { if (!abort.signal.aborted) setSettings(data); })
      .catch(cause => {
        if (abort.signal.aborted) return;
        if (passwordConfirmationExpired(cause)) {
          showAppToast({ type: "error", title: t(passwordExpiredMessage) });
          onPasswordExpired();
        } else {
          showAppToast({ type: "error", title: t("Не удалось загрузить настройки почты") });
          setLoadFailed(true);
        }
      });
    return () => abort.abort();
  }, [attempt, onPasswordExpired, t]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!settings || busy || settings.nextChangeAt) return;
    const inputCode = challenge ? code : settings.twoFactorEnabled ? totp : null;
    if (inputCode !== null && inputCode.length !== 6) {
      showAppToast({ type: "error", title: t("Введите шестизначный код") });
      return;
    }
    setBusy(true);
    try {
      if (challenge) {
        const changed = await apiRequest<Result>(path, {
          method: "PATCH",
          timeoutMs: updateTimeoutMs,
          body: JSON.stringify({ challengeId: challenge.challengeId, code }),
        });
        onChanged(changed.email);
      } else {
        const pending = await apiRequest<Challenge>(path, {
          method: "POST",
          timeoutMs: updateTimeoutMs,
          body: JSON.stringify({ email, totpCode: settings.twoFactorEnabled ? totp : undefined }),
        });
        setTotp("");
        setChallenge(pending);
      }
    } catch (cause) {
      if (!challenge) setCode("");
      showAppToast({
        type: "error",
        title: cause instanceof Error ? t(cause.message) : t("Не удалось сменить почту"),
        durationMs: cause instanceof ApiRequestError && cause.status === 423 ? 7500 : undefined,
      });
      if (passwordConfirmationExpired(cause)) onPasswordExpired();
    } finally {
      setBusy(false);
    }
  };

  if (settings?.nextChangeAt) return <EmailChangeCooldown nextChangeAt={settings.nextChangeAt} />;

  return <div className="space-y-4 p-4 pb-8">
    <div className="flex flex-col items-center gap-2 py-3 text-center">
      <div aria-hidden="true" className="size-24">
        <LottieSticker src="/tgs/telegram-email-check-inbox.json" className="size-full" playing={!reducedMotion} />
      </div>
      <p aria-live="polite" className="max-w-full text-sm wrap-anywhere text-zinc-400">
        {codeEmail
            ? t(sendingCode ? "Отправляем код на {0}." : "Введите код из письма, отправленного на {0}.", { 0: maskSettingsEmail(codeEmail) })
            : t("Подтвердите новый адрес, чтобы использовать его для входа в Eclipse.")}
      </p>
      {!codeEmail && settings?.email && (
        <p className="max-w-full text-sm wrap-anywhere text-zinc-400">
          {t("Текущая почта: {0}", { 0: maskSettingsEmail(settings.email) })}
        </p>
      )}
    </div>

    {settings ? (
      <form onSubmit={submit} onInvalid={event => {
        event.preventDefault();
        const field = event.target;
        if (field instanceof HTMLInputElement && field === event.currentTarget.querySelector(":invalid")) {
          field.focus();
          showAppToast({ type: "error", title: field.validationMessage });
        }
      }} className="space-y-3">
        {codeEmail ? (
          <div className="-mt-1 space-y-2.5">
            <label htmlFor={codeInputId} className="block text-center text-sm text-zinc-100">{t("Код из письма")}</label>
            <AuthOtp id={codeInputId} value={code} onChange={setCode} />
          </div>
        ) : (
          <>
            <div className={fieldWrapClass}>
              <input
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                aria-label={t("Новая электронная почта")}
                placeholder={t("Новая электронная почта")}
                value={email}
                onChange={e => setEmail(e.target.value)}
                className={fieldInputClass}
              />
            </div>
            {settings.twoFactorEnabled && <div className={fieldWrapClass}>
              <input
                id={codeInputId}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                aria-label={t("Код 2FA")}
                placeholder={t("Код 2FA")}
                value={totp}
                onChange={e => setTotp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className={fieldInputClass}
              />
            </div>}
          </>
        )}
        <Button type="submit" disabled={busy} aria-busy={busy} className={actionClass}>
          {challenge && busy ? t("Проверяем код…") : codeEmail ? t("Подтвердить почту") : t("Отправить код")}
        </Button>
        {challenge && <Button type="button" variant="ghost" disabled={busy}
          className="h-auto min-h-11 w-full rounded-full whitespace-normal text-center hover:bg-[color:var(--ui-accent-bg-strong,#8052d930)] hover:text-[color:var(--ui-accent-text,#bba2f1)] dark:hover:bg-[color:var(--ui-accent-bg-strong,#8052d930)]" onClick={() => {
          setChallenge(null);
          setCode("");
        }}>{t("Изменить адрес или запросить новый код")}</Button>}
      </form>
    ) : loadFailed ? (
      <div className="text-center">
        <Button type="button" variant="outline" onClick={() => { setLoadFailed(false); setAttempt(prev => prev + 1); }}>{t("Повторить")}</Button>
      </div>
    ) : (
      <div className="grid place-items-center"><Spinner className="size-5" /></div>
    )}
  </div>;
}
