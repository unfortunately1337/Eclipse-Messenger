"use client";

import { useEffect } from "react";
import { LazyMotion, domMin, m, useReducedMotion } from "framer-motion";
import { useTranslation } from "@/components/LocaleProvider";
import { Button } from "@/components/ui/button";

function CloudMoonRainIcon() {
  const reduced = useReducedMotion();
  return (
    <LazyMotion features={domMin} strict>
      <svg aria-hidden="true" width="92" height="92" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
        className="mx-auto text-[var(--ui-accent-solid,#8054dc)]">
        <m.path
          d="M18.376 14.512a6 6 0 0 0 3.461-4.127c.148-.625-.659-.97-1.248-.714a4 4 0 0 1-5.259-5.26c.255-.589-.09-1.395-.716-1.248a6 6 0 0 0-4.594 5.36"
          style={{ transformBox: "view-box", originX: "16px", originY: "9px" }}
          animate={reduced ? { rotate: 0 } : { rotate: [0, -12, 10, -4, 0] }}
          transition={reduced ? { duration: 0 } : { duration: 0.8, ease: "easeInOut", repeat: Infinity, repeatDelay: 1 }}
        />
        <path d="M3 20a5 5 0 1 1 8.9-4H13a3 3 0 0 1 2 5.24" />
        {["M7 19v2", "M11 20v2"].map((d, index) => (
          <m.path key={d} d={d} strokeDasharray="3"
            animate={reduced ? { strokeDashoffset: 0, opacity: 1 } : {
              strokeDashoffset: [3, 0, 0, 0], opacity: [0, 1, 1, 0],
            }}
            transition={reduced ? { duration: 0 } : {
              delay: index * 0.1, duration: 1.8, times: [0, 0.22, 0.82, 1], ease: "easeOut", repeat: Infinity,
            }}
          />
        ))}
      </svg>
    </LazyMotion>
  );
}

export default function AppError({ error }: { error: Error & { digest?: string } }) {
  const t = useTranslation();
  useEffect(() => {
    console.error("App error boundary:", error);
  }, [error]);

  return (
    <main className="grid min-h-dvh grid-rows-[3fr_auto_5fr] justify-items-center px-5 py-8 text-center">
      <div className="row-start-2 w-full max-w-sm">
        <CloudMoonRainIcon />
        <div role="alert">
          <h2 className="mt-6 text-balance text-xl font-semibold leading-tight">
            {t("Кажется, что-то произошло на нашей стороне...")}
          </h2>
          <p className="mt-2 text-balance text-sm opacity-65">{t("Попробуйте ещё раз и обновите страницу.")}</p>
        </div>
        <Button type="button" onClick={() => window.location.reload()}
          className="mt-6 w-full max-w-60 shadow-none active:scale-[0.98]">
          {t("Повторить")}
        </Button>
      </div>
    </main>
  );
}
