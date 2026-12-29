"use client";

import dynamic from "next/dynamic";
import { useTranslation } from "./LocaleProvider";
import { Spinner } from "./ui/spinner";

const loadAccountPackPicker = () => import("./AccountPackPicker");

export function prefetchAccountPackPicker() {
  // Pointer/keyboard intent improves first open; an unsuccessful hint must not
  // prevent the real open from attempting to load the picker.
  void loadAccountPackPicker().catch(() => {});
}

function LoadingPicker() {
  const t = useTranslation();
  return (
    <div role="status" className="grid h-full place-items-center">
      <Spinner className="motion-reduce:animate-none" />
      <span className="sr-only">{t("Загрузка…")}</span>
    </div>
  );
}

export const DeferredAccountPackPicker = dynamic(loadAccountPackPicker, { ssr: false, loading: LoadingPicker });
