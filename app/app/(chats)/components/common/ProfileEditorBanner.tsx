"use client";

import type { CSSProperties, ReactNode } from "react";
import { ProfileBannerBackdrop } from "./ProfileBannerBackdrop";

export function ProfileEditorBanner({ src, gradient, busy, alt, children }: {
  src: string | null;
  gradient: string | null;
  busy: boolean;
  alt: string;
  children: ReactNode;
}) {
  const hasBanner = Boolean(src || gradient);
  return (
    <div
      data-on-color={hasBanner || undefined}
      className="profile-banner-transition relative flex min-h-[240px] flex-col items-center justify-center overflow-hidden px-4 py-7 md:min-h-[264px]"
      style={{ "--profile-banner-ink": hasBanner ? "#ffffff" : "var(--ui-ink, #fafafa)" } as CSSProperties}
    >
      <ProfileBannerBackdrop gradient={gradient} src={src} uploading={busy} alt={alt} />
      {children}
    </div>
  );
}
