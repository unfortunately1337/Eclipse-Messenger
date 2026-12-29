"use client";

import { MediaBanner } from "@/components/ui/media";
import { MediaUploadTransition } from "@/components/ui/media-upload-transition";

/** Fade the artwork itself into the surrounding panel, keeping foreground content crisp. */
export function ProfileBannerBackdrop({ gradient, src, autoPlay = true, alt, hasMusic, uploading }: {
  gradient?: string | null;
  src?: string | null;
  autoPlay?: boolean;
  alt: string;
  hasMusic?: boolean;
  uploading?: boolean;
}) {
  if (!gradient && !src) return null;
  const media = src ? <MediaBanner src={src} className="absolute inset-0" mediaClassName="object-cover" autoPlay={autoPlay} alt={alt} /> : null;
  return (
    <div className="profile-banner-backdrop" aria-hidden="true" data-has-music={hasMusic || undefined}>
      <div className="profile-banner-artwork" style={{ background: gradient || undefined }}>
        {media && (uploading === undefined ? media : (
          <MediaUploadTransition src={src} busy={uploading} className="absolute inset-0">
            {media}
          </MediaUploadTransition>
        ))}
      </div>
      <div className="profile-banner-soften" />
      <div className="profile-banner-shade" />
    </div>
  );
}
