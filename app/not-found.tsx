"use client";

import { LazyMotion, domMin, m, useReducedMotion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useTranslation } from "@/components/LocaleProvider";
import { Button } from "@/components/ui/button";

function GhostIcon() {
  const reduced = useReducedMotion();
  const loop = reduced
    ? { duration: 0 }
    : { duration: 1.65, ease: "easeInOut" as const, repeat: Infinity, repeatDelay: 0.85 };

  return (
    <LazyMotion features={domMin} strict>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round"
        className="size-[0.86em] overflow-visible text-[var(--ui-accent-solid,#8054dc)]">
        <m.g
          style={{ transformBox: "view-box", originX: "12px", originY: "12px" }}
          animate={reduced ? { y: 0, rotate: 0 } : { y: [0, 1.2, -0.8, 0.6, 0], rotate: [0, -4, 3, -2, 0] }}
          transition={loop}
        >
          <m.path d="M9 10h.01 M15 10h.01"
            animate={reduced ? { x: 0 } : { x: [0, -1.2, 1.2, 1.2, 0] }}
            transition={loop}
          />
          <path d="M12 2a8 8 0 0 0-8 8v12l3-3 2.5 2.5L12 19l2.5 2.5L17 19l3 3V10a8 8 0 0 0-8-8z" />
        </m.g>
      </svg>
    </LazyMotion>
  );
}

export default function NotFound() {
  const t = useTranslation();
  const router = useRouter();

  return (
    <main className="grid min-h-dvh grid-rows-[3fr_auto_5fr] justify-items-center px-5 py-8 text-center">
      <div className="row-start-2 w-full max-w-sm">
        <div aria-hidden="true" className="flex select-none items-center justify-center gap-1 text-[clamp(5rem,24vw,7rem)] font-bold leading-none">
          <span>4</span>
          <GhostIcon />
          <span>4</span>
        </div>
        <h1 className="mt-6 text-xl font-semibold leading-tight">
          <span className="sr-only">404 — </span>{t("Страница не найдена")}
        </h1>
        <p className="mx-auto mt-2 max-w-xs text-balance text-sm opacity-65">
          {t("Возможно, ссылка устарела или страницу удалили.")}
        </p>
        <Button type="button" className="mt-6 w-full max-w-60 shadow-none active:scale-[0.98]"
          onClick={() => window.history.length > 1 ? router.back() : router.replace("/")}>
          {t("Вернуться")}
        </Button>
      </div>
    </main>
  );
}
