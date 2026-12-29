"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { MonkeyPasswordAnimation } from "@/components/auth/AuthAnimation";
import { useTranslation } from "@/components/LocaleProvider";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { showAppToast } from "@/lib/client/app-toast";
import { apiRequest } from "@/lib/client/http";

export function SettingsPasswordChallenge({ description, onVerified }: { description: string; onVerified: () => void }) {
  const t = useTranslation();
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!password || loading) return;
    setLoading(true);
    try {
      const result = await apiRequest<{ verified: boolean }>("/api/settings/verify-password", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
      if (result.verified) {
        setPassword("");
        onVerified();
      }
    } catch (cause) {
      showAppToast({ type: "error", title: cause instanceof Error ? t(cause.message) : t("Неверный пароль") });
    } finally {
      setLoading(false);
    }
  };

  return <div className="mx-auto my-auto flex w-full max-w-[360px] flex-col items-center px-2 py-4 text-center">
    <div className="my-1 flex items-center justify-center">
      <MonkeyPasswordAnimation hasPassword={password.length > 0} showPassword={shown} size={120} />
    </div>
    <h3 className="mt-1 text-[18px] font-bold tracking-tight text-white">{t("Введите пароль")}</h3>
    <p className="mt-1.5 max-w-[280px] text-[13px] leading-snug text-zinc-400">{description}</p>
    <form onSubmit={submit} className="mt-6 w-full space-y-3">
      <input type="text" name="username" autoComplete="username" value="" readOnly tabIndex={-1} aria-hidden="true" className="hidden" />
      <div className="relative flex items-center rounded-[18px] border border-white/[0.08] px-4 py-3.5 transition-colors focus-within:border-[var(--ui-accent-solid,#38bdf8)]">
        <input
          type={shown ? "text" : "password"}
          value={password}
          onChange={event => setPassword(event.target.value)}
          placeholder={t("Введите текущий пароль")}
          aria-label={t("Введите текущий пароль")}
          autoComplete="current-password"
          autoFocus
          maxLength={128}
          className="w-full bg-transparent pr-8 text-[15px] text-white outline-none placeholder:text-zinc-500"
        />
        <button
          type="button"
          onClick={() => setShown(prev => !prev)}
          aria-label={t(shown ? "Скрыть пароль" : "Показать пароль")}
          className="absolute right-3.5 cursor-pointer text-zinc-400 transition-colors hover:text-white"
        >
          {shown ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      <Button type="submit" disabled={loading || !password} className="h-11 w-full cursor-pointer rounded-full bg-[var(--ui-accent-solid,#8052d9)] text-sm font-bold text-[color:var(--ui-accent-contrast,#fff)] shadow-md transition-all hover:bg-[var(--ui-accent-solid,#8052d9)] hover:brightness-110 active:scale-98">
        {loading ? <Spinner className="size-4 text-[color:var(--ui-accent-contrast,#fff)]" /> : t("Продолжить")}
      </Button>
    </form>
  </div>;
}
