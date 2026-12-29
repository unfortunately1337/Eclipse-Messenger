"use client";
import { useRef, useState, type AnchorHTMLAttributes } from "react";
import { loadEncryptedMediaBlob } from "@/lib/client/media-crypto";
import { getMediaBlobCacheGeneration } from "@/lib/client/media-cache";
import { showAppToast } from "@/lib/client/app-toast";
import { useTranslation } from "@/components/LocaleProvider";

/** Documents are fetched on demand, not while listing an entire Files tab. */
export function MediaDownloadLink({ src, filename, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { src: string; filename: string }) {
  const t = useTranslation();
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const encrypted = src.includes("#eclipse-e2e=");
  return <a {...props} href={encrypted ? "#download" : src || undefined} download={filename} aria-busy={busy} aria-disabled={!src || busy}
    onClick={async event => {
      props.onClick?.(event);
      if (!encrypted || event.defaultPrevented) return;
      event.preventDefault();
      if (busyRef.current) return;
      busyRef.current = true; setBusy(true);
      const generation = getMediaBlobCacheGeneration();
      try {
        const blob = await loadEncryptedMediaBlob(src);
        if (generation !== getMediaBlobCacheGeneration()) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a"); link.href = url; link.download = filename; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
      } catch {
        if (generation === getMediaBlobCacheGeneration()) showAppToast({ type: "error", title: t("Файл недоступен") });
      } finally { busyRef.current = false; setBusy(false); }
    }}>{children}</a>;
}
