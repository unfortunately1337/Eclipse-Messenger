"use client";

import UseAnimations from "react-useanimations";
import atSign from "react-useanimations/lib/atSign";

export default function AnimatedAtSign({ size = 88 }: { size?: number }) {
  return <UseAnimations animation={atSign} size={size} autoplay loop={false} strokeColor="currentColor" aria-hidden />;
}
