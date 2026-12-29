"use client";

import Content from "./ProfileQrPanelContent";
import type { ProfileQrPanelProps } from "./ProfileQrPanelContent";

// Kept for existing hover/focus handlers; the panel and QR encoder are already bundled.
export const preloadProfileQrPanel = () => undefined;

/** Render the complete QR screen on the first frame, without a loading shell. */
export default function ProfileQrPanel(props: ProfileQrPanelProps) {
  return <Content {...props} />;
}
