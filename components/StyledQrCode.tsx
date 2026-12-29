"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useIsPresent } from "framer-motion";
import { drawQrCode } from "@/lib/client/qr-code";

/** The same readable, connected QR geometry for profiles, login and authenticator setup. */
export function StyledQrCode({ value, fallbackUrl, label, size, className = "", immediate = false, onReady, onError }: {
  value: string;
  fallbackUrl?: string | null;
  label: string;
  size?: number;
  className?: string;
  immediate?: boolean;
  onReady?: (canvas: HTMLCanvasElement, value: string) => void;
  onError?: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const present = useIsPresent();
  const [failedValue, setFailedValue] = useState<string | null>(null);
  const [drawnValue, setDrawnValue] = useState<string | null>(null);
  const sourceIsImage = value.startsWith("data:image/");
  const fallback = sourceIsImage ? value : fallbackUrl;
  const useFallback = Boolean(fallback && (sourceIsImage || failedValue === value));

  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!present || !canvas || !value || useFallback) return;
    try {
      drawQrCode(canvas, value);
      // Commit the drawn canvas before paint so its first visible frame is complete.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDrawnValue(value);
      onReady?.(canvas, value);
    } catch {
      setFailedValue(value);
      onError?.();
    }
  }, [value, present, useFallback, onReady, onError]);

  const style = size ? { width: size, height: size, maxWidth: "100%" } : undefined;
  const classes = `block aspect-square rounded-[24px] bg-white ${size ? "" : "w-full"} ${className}`;
  return useFallback ? <img src={fallback!} alt={label} style={style} className={classes} />
    : <canvas ref={ref} data-qr-code role="img" aria-label={label} aria-busy={drawnValue !== value} style={{ ...style, opacity: drawnValue === value ? 1 : 0 }} className={`${classes} ${immediate ? "" : "transition-opacity duration-150 motion-reduce:transition-none"}`} />;
}
