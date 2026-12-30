"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { artworkMediaUrl, PROFILE_BANNER_CROP_RATIO, readArtworkCrop } from "@/lib/artwork-crop";
import { cn } from "@/lib/utils";
import { useAnimationVisibility } from "@/lib/client/use-animation-visibility";
import { Avatar } from "@/components/ui/avatar";
import { useRetainedMediaUrl } from "@/lib/client/use-retained-media";
import { useMediaNearViewport } from "@/lib/client/use-media-near-viewport";
import { cacheMediaPreviewDetails, getCachedMediaUrl, getDecodedMediaPreview, isMediaDecoded, markMediaDecoded } from "@/lib/client/media-cache";
import { rememberDecodedMediaPreview } from "@/lib/client/media-preview";
import { buildInitials, initialsSize, pickInitialsPalette, readDefaultAvatarPalette } from "@/lib/default-avatar";

const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogg|ogv)(\?|#|$)/i;
const GIF_EXT = /\.gif(\?|#|$)/i;

const loadedAvatarUrls = new Set<string>();

export function isAvatarLoaded(url?: string | null): boolean {
  if (!url) return false;
  return loadedAvatarUrls.has(url);
}

export function preloadAvatar(url?: string | null) {
  if (typeof document !== "undefined" && document.documentElement.dataset.economy === "true") return;
  if (!url || typeof window === "undefined" || loadedAvatarUrls.has(url) || isVideoUrl(url)) return;
  const img = new Image();
  img.onload = () => {
    loadedAvatarUrls.add(url);
  };
  img.src = url;
}

export function isVideoUrl(src?: string | null) {
  if (!src) return false;
  return VIDEO_EXT.test(src);
}

export function isGifUrl(src?: string | null) {
  if (!src) return false;
  return GIF_EXT.test(src);
}

export function isRealMediaAvatar(src?: string | null): boolean {
  if (!src || typeof src !== "string") return false;
  const trimmed = src.trim();
  if (!trimmed || trimmed === "null" || trimmed === "undefined") return false;
  if (trimmed.startsWith("data:image/svg+xml") || trimmed.startsWith("<svg") || trimmed.includes("<svg")) {
    return false;
  }
  return true;
}

export function useAutoplayOnVisible(ref: React.RefObject<HTMLVideoElement | null>, enabled: boolean, src?: string | null) {
  const visible = useAnimationVisibility(ref, enabled);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (enabled && visible) void video.play().catch(() => {});
    else video.pause();
    return () => video.pause();
  }, [enabled, ref, src, visible]);
}

type MediaAvatarProps = {
  src?: string | null;
  alt: string;
  className?: string;
  videoClassName?: string;
  imgClassName?: string;
  fallbackText?: string;
  autoPlay?: boolean;
  shape?: "circle" | "square";
};

const revealClass = "transition-opacity duration-150 ease-out motion-reduce:transition-none";
function progressivePreview(src: string | null | undefined, video: boolean) {
  if (!src) return;
  const cached = getDecodedMediaPreview(src);
  if (cached) return cached;
  if (!video && (src.startsWith("/media/") || src.startsWith("/uploads/"))) return `/api/media/preview?url=${encodeURIComponent(src)}`;
}
function BlurredMediaPreview({ src }: { src?: string }) {
  if (!src) return null;
  return <img src={src} alt="" aria-hidden loading="lazy" decoding="async" onError={event => { event.currentTarget.style.opacity = "0"; }}
    className="pointer-events-none absolute inset-0 size-full scale-110 object-cover blur-[8px]" />;
}

// Center the confirmed crop inside the same cover geometry the artwork uses.
export function ArtworkFrame({ src, ratio, children }: { src?: string | null; ratio: number; children: (style?: CSSProperties) => ReactNode }) {
  const crop = readArtworkCrop(src);
  if (!crop) return children();
  const width = `max(100cqw, ${100 * ratio}cqh)`;
  const height = `max(${100 / ratio}cqw, 100cqh)`;
  return <span className="pointer-events-none absolute inset-0 overflow-hidden [container-type:size]">
    {children({
      position: "absolute", inset: "auto", maxWidth: "none", maxHeight: "none", objectFit: "fill", borderRadius: 0,
      width: `calc(${width} * ${1 / crop.width})`,
      height: `calc(${height} * ${1 / crop.height})`,
      left: `calc(50% - ${width} * ${0.5 + crop.x / crop.width})`,
      top: `calc(50% - ${height} * ${0.5 + crop.y / crop.height})`,
    })}
  </span>;
}

function InitialsAvatar({ name, palette, alt }: {
  name: string; palette: readonly [string, string] | null; alt: string;
}) {
  const [start, end] = palette ?? pickInitialsPalette(name, "");
  const initials = buildInitials(name);
  const size = initialsSize(initials);
  return (
    <svg viewBox="0 0 320 320" className="absolute inset-0 size-full select-none" data-avatar-initials
      aria-hidden={!alt} role={alt ? "img" : undefined} aria-label={alt || undefined}
      style={{ backgroundImage: "linear-gradient(138deg, " + start + ", " + end + ")" }}>
      <text x="160" y={160 + size * .35} textAnchor="middle" fill="white"
        style={{ fontFamily: "Nunito, ui-rounded, system-ui, sans-serif", fontSize: size, fontWeight: 800, letterSpacing: 0 }}>
        {initials}
      </text>
    </svg>
  );
}

export const MediaAvatar = memo(function MediaAvatar({ src, alt, className, videoClassName, imgClassName, fallbackText, autoPlay = true, shape = "circle" }: MediaAvatarProps) {
  const palette = useMemo(() => readDefaultAvatarPalette(src), [src]);
  const hasMedia = Boolean(src && !palette && src !== "null" && src !== "undefined");
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const nearViewport = useMediaNearViewport(containerRef, hasMedia);
  const resolvedSrc = useRetainedMediaUrl(hasMedia ? artworkMediaUrl(src) : null, nearViewport);
  const isVideo = isVideoUrl(src);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  useAutoplayOnVisible(videoRef, Boolean(isVideo && autoPlay && resolvedSrc), resolvedSrc);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(() => (isMediaDecoded(resolvedSrc) ? resolvedSrc : null));
  const ready = Boolean(resolvedSrc && loadedSrc === resolvedSrc);
  useLayoutEffect(() => {
    if (!resolvedSrc || loadedSrc === resolvedSrc) return;
    const media = isVideo ? videoRef.current : imageRef.current;
    if (media && (isVideo ? (media as HTMLVideoElement).readyState >= 2 : (media as HTMLImageElement).complete && (media as HTMLImageElement).naturalWidth > 0)) setLoadedSrc(resolvedSrc);
  }, [resolvedSrc, isVideo, loadedSrc]);
  const finish = (media: HTMLImageElement | HTMLVideoElement) => {
    if (!src) return;
    loadedAvatarUrls.add(src);
    setLoadedSrc(resolvedSrc);
    markMediaDecoded(resolvedSrc);
    try {
      const details = rememberDecodedMediaPreview(src, media);
      if (resolvedSrc) cacheMediaPreviewDetails(resolvedSrc, details);
    } catch { /* A preview failure must not hide successfully decoded media. */ }
  };
  const fail = () => {
    if (src) loadedAvatarUrls.delete(src);
    setLoadedSrc(null);
  };
  const image = <>
      {!ready && <InitialsAvatar name={alt.trim() || fallbackText || "U"} palette={palette} alt={hasMedia ? "" : alt} />}
      {resolvedSrc && <ArtworkFrame src={src} ratio={1}>{cropStyle => isVideo ? <video data-avatar-video key={resolvedSrc} ref={videoRef} onError={fail} src={resolvedSrc} muted loop playsInline preload="metadata" autoPlay={false}
        onLoadedData={event => finish(event.currentTarget)} aria-label={alt}
        className={cn("relative size-full object-cover transition-opacity duration-150 motion-reduce:transition-none", videoClassName)} style={{ ...cropStyle, opacity: ready ? 1 : 0 }} />
        : <img key={resolvedSrc} ref={imageRef} onError={fail} src={resolvedSrc} alt={alt} decoding="async" onLoad={event => finish(event.currentTarget)}
          className={cn("relative aspect-square size-full object-cover select-none transition-opacity duration-150 motion-reduce:transition-none", imgClassName)} style={{ ...cropStyle, opacity: ready ? 1 : 0 }} />}</ArtworkFrame>}
    </>;
  return <Avatar ref={containerRef} className={cn(className, shape === "square" && "rounded-none")}>
    {image}
  </Avatar>;
});

type MediaBannerProps = {
  src?: string | null;
  className?: string;
  mediaClassName?: string;
  overlayClassName?: string;
  autoPlay?: boolean;
  alt?: string;
};

export const MediaBanner = memo(function MediaBanner({ src, className, mediaClassName, overlayClassName, autoPlay = true, alt = "banner" }: MediaBannerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const nearViewport = useMediaNearViewport(containerRef, Boolean(src));
  const baseUrl = useMemo(() => artworkMediaUrl(src) ?? "", [src]);
  const isVideo = isVideoUrl(src);
  // Stream video banners directly over Range requests instead of blocking on a full blob fetch.
  const retainedImageSrc = useRetainedMediaUrl(isVideo ? null : baseUrl, !isVideo && nearViewport);
  const [fallbackToDirectSrc, setFallbackToDirectSrc] = useState<string | null>(null);
  const resolvedSrc = useMemo(() => {
    if (!baseUrl || !nearViewport) return "";
    if (fallbackToDirectSrc === baseUrl) return baseUrl;
    if (isVideo) return getCachedMediaUrl(baseUrl);
    return retainedImageSrc;
  }, [baseUrl, fallbackToDirectSrc, isVideo, nearViewport, retainedImageSrc]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  useAutoplayOnVisible(videoRef, Boolean(isVideo && autoPlay && resolvedSrc), resolvedSrc);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(() => isMediaDecoded(resolvedSrc) ? resolvedSrc : null);
  const ready = Boolean(resolvedSrc && loadedSrc === resolvedSrc);
  useLayoutEffect(() => {
    const media = isVideo ? videoRef.current : imageRef.current;
    if (media && (isVideo ? (media as HTMLVideoElement).readyState >= 2 : (media as HTMLImageElement).complete && (media as HTMLImageElement).naturalWidth > 0)) setLoadedSrc(resolvedSrc);
  }, [resolvedSrc, isVideo]);
  const finish = (media: HTMLImageElement | HTMLVideoElement) => {
    if (!src) return;
    loadedAvatarUrls.add(src);
    setLoadedSrc(resolvedSrc);
    markMediaDecoded(resolvedSrc);
    try {
      const details = rememberDecodedMediaPreview(src, media);
      if (resolvedSrc) cacheMediaPreviewDetails(resolvedSrc, details);
    } catch { /* A preview failure must not hide successfully decoded media. */ }
  };
  const fail = () => {
    if (src) loadedAvatarUrls.delete(src);
    setLoadedSrc(null);
    if (baseUrl && resolvedSrc && resolvedSrc !== baseUrl) {
      setFallbackToDirectSrc(baseUrl);
    }
  };
  const style = { opacity: ready ? 1 : 0 };
  return <div ref={containerRef} className={cn("relative overflow-hidden", className)}>
    {!ready && nearViewport && !readArtworkCrop(src) && <BlurredMediaPreview src={progressivePreview(src, isVideo)} />}
    {resolvedSrc && <ArtworkFrame src={src} ratio={PROFILE_BANNER_CROP_RATIO}>{cropStyle => isVideo ? <video key={resolvedSrc} ref={videoRef} src={resolvedSrc} muted loop playsInline preload="auto" autoPlay={false} onLoadedData={event => finish(event.currentTarget)} onCanPlay={event => finish(event.currentTarget)} onError={fail}
      className={cn("absolute inset-0 size-full object-cover", revealClass, mediaClassName)} aria-label={alt} style={{ ...style, ...cropStyle }} />
      : <img key={resolvedSrc} ref={imageRef} src={resolvedSrc} alt={alt} loading="eager" decoding="async" onLoad={event => finish(event.currentTarget)} onError={fail}
        className={cn("absolute inset-0 size-full object-cover", revealClass, mediaClassName)} style={{ ...style, ...cropStyle }} />}</ArtworkFrame>}
    {overlayClassName ? <div className={cn("pointer-events-none absolute inset-0", overlayClassName)} /> : null}
  </div>;
});
