"use client";

import { useRef } from "react";
import { getDecodedMediaPreview } from "@/lib/client/media-cache";
import { getEncryptedMediaPreview } from "@/lib/client/media-crypto";
import { useResolvedMedia } from "@/lib/client/use-resolved-media-url";
import { useMediaNearViewport } from "@/lib/client/use-media-near-viewport";
import { ChatImageThumb, ChatVideoThumb } from "./media-thumbnails";

/** Keep the original attachment identity and its preview while decryption runs. */
export function ProfileMediaThumb({ src, preview, video = false, alt = "", className }: {
  src: string; preview?: string; video?: boolean; alt?: string; className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const near = useMediaNearViewport(ref);
  // A gallery cell needs the embedded poster, not the complete encrypted video.
  // The viewer requests playback on click; an already cached video stays usable.
  const { url: resolved, expired } = useResolvedMedia(src, near && !video);
  const poster = expired ? undefined : getEncryptedMediaPreview(src) ?? preview ?? getDecodedMediaPreview(resolved || src);
  return <span ref={ref} className="block h-full w-full">{video
    ? <ChatVideoThumb src={expired || !near ? "" : resolved} preview={poster} fill autoPlay={false} className={className} />
    : <ChatImageThumb src={expired || !near ? "" : resolved} preview={poster} fill alt={alt} className={className} />}</span>;
}
