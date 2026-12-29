import type { CSSProperties } from "react";

/** Outgoing themes use vertical gradients; the tail meets their bottom stop. */
export function getMessageTailColor(surface?: CSSProperties): string {
  if (!surface) return "#ffffff";
  const mixedTail = (surface as CSSProperties & { "--eclipse-gradient-tail"?: string })["--eclipse-gradient-tail"];
  if (mixedTail) return mixedTail;
  if (surface.backgroundColor) return String(surface.backgroundColor);
  const background = String(surface.backgroundImage || surface.background || "");
  if (background.includes("--default-message-gradient")) return "var(--default-message-tail, #7c4edc)";
  if (background.includes("gradient(")) {
    const colors = background.match(/#[\da-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/gi);
    if (colors?.length) return colors[colors.length - 1]!;
  }
  return String((surface as CSSProperties & { "--tail-color"?: string })["--tail-color"] || surface.background || "currentColor");
}
