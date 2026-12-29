"use client";

import { useEffect, useRef, useState, type PointerEvent, type Ref } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, X } from "lucide-react";
import { useTranslation } from "@/components/LocaleProvider";
import { LIQUID_GLASS_STYLE } from "@/components/ui/skiper91";
import { PROFILE_BANNER_CROP_RATIO, type ArtworkCrop, type ArtworkSelection } from "@/lib/artwork-crop";
import { showAppToast } from "@/lib/client/app-toast";
import { deferNavigationMedia } from "@/lib/client/panel-motion";
import { HEIC_IMAGE_TYPES, isGifFile } from "../../client/media-files";
import { convertHeicToJpeg } from "../../client/media-recording";

type Dimensions = { width: number; height: number };
type Position = { x: number; y: number };
type Viewport = { zoom: number; position: Position };
const center = { x: 0.5, y: 0.5 };
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

function getCrop(source: Dimensions, frameRatio: number, zoom: number, position: Position): ArtworkCrop {
  const sourceRatio = source.width / source.height;
  const width = Math.min(1, frameRatio / sourceRatio) / zoom;
  const height = Math.min(1, sourceRatio / frameRatio) / zoom;
  return {
    x: clamp(position.x - width / 2, 0, 1 - width),
    y: clamp(position.y - height / 2, 0, 1 - height),
    width,
    height,
  };
}

function moveCrop(source: Dimensions, ratio: number, viewport: Viewport, from: Position, to: Position, zoom: number): Viewport {
  const start = getCrop(source, ratio, viewport.zoom, viewport.position);
  const next = getCrop(source, ratio, zoom, center);
  return {
    zoom,
    position: {
      x: clamp(start.x + start.width * from.x + next.width * (0.5 - to.x), next.width / 2, 1 - next.width / 2),
      y: clamp(start.y + start.height * from.y + next.height * (0.5 - to.y), next.height / 2, 1 - next.height / 2),
    },
  };
}

function measureGesture(points: Map<number, Position>) {
  const [first, second] = points.values();
  if (!first) return null;
  if (!second) return { point: first, distance: 0 };
  return {
    point: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
    distance: Math.hypot(first.x - second.x, first.y - second.y),
  };
}

function framePoint(element: HTMLDivElement, point: Position) {
  const rect = element.getBoundingClientRect();
  return { x: (point.x - rect.left) / rect.width, y: (point.y - rect.top) / rect.height };
}

async function exportImage(image: HTMLImageElement, file: File, crop: ArtworkCrop, maxWidth: number) {
  const width = crop.width * image.naturalWidth;
  const height = crop.height * image.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(Math.min(width, maxWidth)));
  canvas.height = Math.max(1, Math.round(canvas.width * height / width));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error();
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, crop.x * image.naturalWidth, crop.y * image.naturalHeight, width, height, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", 0.9));
  if (!blob) throw new Error();
  const extension = blob.type === "image/webp" ? ".webp" : ".png";
  return new File([blob], file.name.replace(/\.[^.]+$/, "") + extension, { type: blob.type });
}

const control = "pointer-events-auto grid size-11 shrink-0 place-items-center rounded-full border text-white transition-transform active:scale-95 disabled:opacity-45";

function ArtworkCropDialog({ file, kind, onCancel, onConfirm }: {
  file: File;
  kind: "avatar" | "banner";
  onCancel: () => void;
  onConfirm: (selection: ArtworkSelection) => void;
}) {
  const t = useTranslation();
  const reducedMotion = useReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, Position>());
  const gesture = useRef<(NonNullable<ReturnType<typeof measureGesture>> & { viewport: Viewport }) | null>(null);
  const [src, setSrc] = useState("");
  const [source, setSource] = useState<Dimensions | null>(null);
  const [viewport, setViewport] = useState<Viewport>({ zoom: 1, position: center });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const avatar = kind === "avatar";
  const ratio = avatar ? 1 : PROFILE_BANNER_CROP_RATIO;
  const photoRatio = source ? source.width / source.height : 1;
  const avatarWidth = `min(calc(100vw - 24px), 760px, calc(min(84dvh, 720px) * ${photoRatio}))`;
  const video = file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v|ogv|ogg)$/i.test(file.name);
  const animated = video || isGifFile(file) || /\.(webp|apng)$/i.test(file.name) || /image\/(webp|apng)/.test(file.type);
  const crop = source && getCrop(source, ratio, viewport.zoom, viewport.position);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onCancel]);

  useEffect(() => {
    let active = true;
    let url = "";
    const prepare = async () => {
      const heic = HEIC_IMAGE_TYPES.has(file.type) || /\.hei[cf]$/i.test(file.name);
      const prepared = heic ? await convertHeicToJpeg(file) : file;
      if (!active) return;
      url = URL.createObjectURL(prepared);
      setSrc(url);
    };
    void prepare().catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    const node = stage.current;
    const dimensions = source;
    if (!node || !dimensions || busy || failed) return;
    function wheel(event: WheelEvent) {
      if (!frame.current) return;
      event.preventDefault();
      const point = framePoint(frame.current, { x: event.clientX, y: event.clientY });
      const anchor = { x: clamp(point.x, 0, 1), y: clamp(point.y, 0, 1) };
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1);
      setViewport(current => moveCrop(dimensions!, ratio, current, anchor, anchor, clamp(current.zoom * Math.exp(-delta / 480), 1, 4)));
    }
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [busy, failed, ratio, source]);

  function rebaseGesture() {
    const current = measureGesture(pointers.current);
    gesture.current = current ? { ...current, viewport } : null;
  }

  function pan(event: PointerEvent<HTMLDivElement>) {
    const start = gesture.current;
    if (!start || !pointers.current.has(event.pointerId) || !source || !frame.current) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const current = measureGesture(pointers.current);
    if (!current) return;
    const zoom = start.distance > 0 ? clamp(start.viewport.zoom * current.distance / start.distance, 1, 4) : start.viewport.zoom;
    setViewport(moveCrop(source, ratio, start.viewport, framePoint(frame.current, start.point), framePoint(frame.current, current.point), zoom));
  }

  async function confirm() {
    if (!crop || busy || failed) return;
    setBusy(true);
    try {
      if (animated) onConfirm({ file, crop });
      else if (image.current) onConfirm({ file: await exportImage(image.current, file, crop, avatar ? 512 : 1600) });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const mediaStyle = crop ? {
    width: `${100 / crop.width}%`,
    height: `${100 / crop.height}%`,
    left: `${-100 * crop.x / crop.width}%`,
    top: `${-100 * crop.y / crop.height}%`,
  } : { visibility: "hidden" as const };
  const mediaClass = "pointer-events-none absolute max-w-none select-none";
  const title = t(avatar ? "Обрезать аватар" : "Обрезать баннер");

  return createPortal(<motion.div
    className={`fixed inset-0 z-[400] grid place-items-center md:p-4 ${avatar ? "bg-black/55" : "md:bg-black/55"}`}
    initial={reducedMotion ? false : { opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: reducedMotion ? 0 : 0.2 }}>
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-artwork-editor
      initial={reducedMotion ? false : { opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
      transition={{ duration: reducedMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
      onAnimationStart={reducedMotion ? undefined : deferNavigationMedia}
      style={avatar ? { width: avatarWidth, height: `calc(${avatarWidth} / ${photoRatio})` } : undefined}
      className={`relative text-white will-change-transform [--app-panel-background:#29292ed9] [--app-panel-border:#ffffff18] [--app-panel-filter:blur(12px)] [--app-panel-highlight:inset_0_1px_0_#ffffff15] ${avatar
        ? ""
        : "h-dvh w-full overflow-hidden bg-black md:h-[min(640px,calc(100dvh-2rem))] md:max-w-[640px] md:rounded-[28px] md:border md:border-white/10 md:shadow-2xl"}`}>
        <header className={`pointer-events-none absolute z-10 flex items-center justify-between px-4 pt-[max(12px,env(safe-area-inset-top))] md:px-6 md:pt-5 ${avatar
          ? `left-1/2 w-full min-w-[min(250px,calc(100vw-24px))] -translate-x-1/2 gap-2 ${photoRatio > 2.8 ? "bottom-full pb-2" : "top-0"}`
          : "inset-x-0 top-0"}`}>
          <button type="button" autoFocus data-liquid-glass style={LIQUID_GLASS_STYLE} className={control} onClick={onCancel} disabled={busy} aria-label={t("Отмена")}><X size={21} /></button>
          <h2 className="text-[16px] font-semibold tracking-tight text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]">{t("Обрезать")}</h2>
          <button type="button" data-liquid-glass style={LIQUID_GLASS_STYLE} className={control} onClick={() => void confirm()} disabled={!crop || busy || failed} aria-label={t("Сохранить кадр")}><Check size={23} /></button>
        </header>
        <div ref={stage} role="group" aria-label={t("Кадр изображения")} tabIndex={0} data-artwork-crop-stage={kind}
          className={`relative grid h-full w-full touch-none cursor-grab place-items-center overflow-hidden focus-visible:outline-none active:cursor-grabbing ${avatar ? "" : "bg-black"}`}
          onPointerDown={event => {
            if (!crop || busy || failed || pointers.current.size >= 2 || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            rebaseGesture();
          }}
          onPointerMove={pan}
          onLostPointerCapture={event => { if (pointers.current.delete(event.pointerId)) rebaseGesture(); }}
          onKeyDown={event => {
            if (!source || busy || failed) return;
            if (event.key === "+" || event.key === "=" || event.key === "-") {
              event.preventDefault();
              const multiplier = event.key === "-" ? 0.85 : 1.18;
              setViewport(current => moveCrop(source, ratio, current, center, center, clamp(current.zoom * multiplier, 1, 4)));
            }
          }}>
          {/* At zoom 1, the square is the photo's short side; the full image
              and the interaction surface have the same edges in both axes. */}
          <div ref={frame} className={avatar ? "relative" : "relative w-[min(100vw,calc(68dvh*4/3),640px)] md:w-[min(90%,calc(68dvh*4/3),640px)]"}
            style={avatar ? { aspectRatio: ratio, width: `${100 * Math.min(1, 1 / photoRatio)}%` } : { aspectRatio: ratio }}>
            {src && (video
              ? <video src={src} className={mediaClass} style={mediaStyle} muted loop autoPlay playsInline onError={() => setFailed(true)}
                  onLoadedMetadata={event => setSource({ width: event.currentTarget.videoWidth, height: event.currentTarget.videoHeight })} />
              : /* Local object URL used for the canvas export. */
                // eslint-disable-next-line @next/next/no-img-element
                <img ref={image} src={src} alt="" draggable={false} className={mediaClass} style={mediaStyle} onError={() => setFailed(true)}
                  onLoad={event => setSource({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />)}
            {crop && !failed && <div aria-hidden data-artwork-crop-guide={kind}
              className={`pointer-events-none absolute inset-0 ${avatar
                ? "rounded-full border border-white/85 shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
                : "rounded-none shadow-[0_0_0_100vmax_rgba(0,0,0,0.72)]"}`} />}
          </div>
          {failed && <p role="alert" className="absolute inset-x-4 text-center text-sm">{t("Не удалось обработать файл")}</p>}
        </div>
    </motion.div>
  </motion.div>, document.body);
}

export function ArtworkFileInput({ id, inputRef, kind = "avatar", accept, disabled, onSelect }: {
  id?: string;
  inputRef?: Ref<HTMLInputElement>;
  kind?: "avatar" | "banner";
  accept: string;
  disabled?: boolean;
  onSelect: (selection: ArtworkSelection) => void | Promise<void>;
}) {
  const t = useTranslation();
  const [file, setFile] = useState<File | null>(null);
  return <>
    <input id={id} ref={inputRef} type="file" accept={accept} disabled={disabled} className="hidden" onChange={event => {
      const picked = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (picked) setFile(picked);
    }} />
    <AnimatePresence>
      {file && <ArtworkCropDialog key="artwork-crop" file={file} kind={kind} onCancel={() => setFile(null)} onConfirm={selection => {
        setFile(null);
        void Promise.resolve(onSelect(selection)).catch(() => showAppToast({ type: "error", title: t("Не удалось загрузить фото.") }));
      }} />}
    </AnimatePresence>
  </>;
}
