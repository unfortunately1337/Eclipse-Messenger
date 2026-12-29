"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useAnimatedTheme } from "@/lib/client/use-animated-theme";
import { useTranslation } from "@/components/LocaleProvider";
import { MessageBubbleTail } from "./MessageBubbles";

export function AppearanceThemeSelector() {
  const { theme, changeTheme } = useAnimatedTheme();
  const reducedMotion = useReducedMotion();
  const t = useTranslation();
  const transition = reducedMotion ? { duration: 0 } : { type: "spring" as const, stiffness: 420, damping: 34 };
  return <section aria-label={t("Тема приложения")} className="space-y-2" data-appearance-theme>
    <h3 className="px-2 text-[12px] font-semibold uppercase tracking-wider text-zinc-400">{t("Тема приложения")}</h3>
    <div className="grid grid-cols-2 gap-2.5 rounded-[24px] bg-white/[0.04] p-2">
      {(["dark", "light"] as const).map(value => {
        const light = value === "light", selected = (theme ?? "light") === value;
        const accent = light ? "#228855" : "#8052d9";
        const incoming = light ? "#fff" : "#252527", bottom = light ? "#228855" : "#7c4edc";
        return <button key={value} type="button" aria-pressed={selected} onClick={event => changeTheme(value, event)}
          className="group relative min-w-0 cursor-pointer rounded-[18px] p-1.5 text-left transition-transform duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-current">
          {selected && (
            <motion.span
              layoutId="appearance-theme-active"
              transition={transition}
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-[18px] bg-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_rgba(0,0,0,0.18)]"
            />
          )}
          <div data-theme-preview aria-hidden className={`relative z-10 h-[112px] overflow-hidden rounded-[13px] transition-[opacity,transform] duration-200 ${selected ? "scale-100 opacity-100" : "scale-[0.97] opacity-65 group-hover:scale-[0.99] group-hover:opacity-90"}`} style={{ background: light ? "linear-gradient(135deg,#e6efdc,#d4e6df)" : "linear-gradient(135deg,#171820,#0d1015)" }}>
            <div className="pointer-events-none absolute inset-0 opacity-[0.12]" style={{ background: light ? "#42775e" : "#d2cde7", maskImage: "url('/chat-bg-official.svg')", WebkitMaskImage: "url('/chat-bg-official.svg')", maskSize: "120px auto", WebkitMaskSize: "120px auto" }} />
            <div className="absolute inset-x-1.5 top-1.5 flex h-4 items-center justify-between gap-1">
              <span className="size-4 rounded-full" style={{ background: light ? "#ffffffe6" : "#26262be6" }} />
              <span className="h-4 w-[54%] rounded-full" style={{ background: light ? "#ffffffe6" : "#26262be6" }} />
              <span className="size-4 rounded-full" style={{ background: accent }} />
            </div>
            <div className="absolute left-3 top-[37px] h-[18px] w-[43%] rounded-[8px] rounded-bl-none" style={{ background: incoming }}>
              <MessageBubbleTail compact isMine={false} hasTail fillColor={incoming} className="h-2 w-[3.5px] -left-[3px]" />
            </div>
            <div className="absolute right-3 top-[63px] h-[18px] w-[52%] rounded-[8px] rounded-br-none" style={{ background: light ? "linear-gradient(#45b77b,#228855)" : "linear-gradient(#a78bfa,#7c4edc)" }}>
              <MessageBubbleTail compact isMine hasTail fillColor={bottom} className="h-2 w-[3.5px] -right-[3px]" />
            </div>
            <div className="absolute bottom-1.5 left-1.5 right-1.5 flex h-[15px] items-center gap-1">
              <span className="size-[15px] shrink-0 rounded-full" style={{ background: light ? "#ffffffe6" : "#26262be6" }} />
              <span className="h-[15px] min-w-0 flex-1 rounded-full" style={{ background: light ? "#ffffffe6" : "#26262be6" }} />
              <span className="size-[15px] shrink-0 rounded-full" style={{ background: accent }} />
            </div>
          </div>
          <span className={`relative z-10 block px-1 pt-2 pb-1 text-center text-[13px] font-medium transition-colors duration-200 ${selected ? "text-white" : "text-zinc-400 group-hover:text-zinc-200"}`}>
              {t(light ? "Светлая" : "Тёмная")}
          </span>
        </button>;
      })}
    </div>
  </section>;
}
