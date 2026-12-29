import type { CSSProperties } from "react";

export function getPanelVisualStyle(transparent: boolean): CSSProperties {
  return {
    backgroundColor: transparent ? "var(--material-panel-glass, rgba(24, 24, 28, 0.92))" : "var(--material-panel-solid, #1c1c1e)",
    backgroundImage: transparent ? "var(--material-glass-sheen, none)" : "none",
    borderColor: transparent ? "var(--material-border, rgba(255,255,255,0.07))" : "transparent",
    boxShadow: transparent ? "var(--material-highlight, inset 0 1px 0 rgba(255,255,255,0.06))" : "none",
    backdropFilter: transparent ? "var(--material-glass-filter, blur(8px) saturate(1.05))" : "none",
    WebkitBackdropFilter: transparent ? "var(--material-glass-filter, blur(8px) saturate(1.05))" : "none",
  };
}

// Notifications keep the same lightweight glass even over solid panels.
export const toastVisualStyle = getPanelVisualStyle(true);

/** Material shared by the composer and the floating participant panels. */
export function getComposerVisualStyle(transparent: boolean): CSSProperties {
  return {
    backgroundColor: "rgba(24, 24, 24, 0.72)",
    borderColor: "var(--material-border, rgba(255,255,255,0.08))",
    boxShadow: "0 14px 34px rgba(0,0,0,0.24), inset 0 1px 0 rgba(255,255,255,0.055)",
    backdropFilter: "blur(16px) saturate(1.05)",
    WebkitBackdropFilter: "blur(16px) saturate(1.05)",
    ...getPanelVisualStyle(transparent),
  };
}

export function getProfileMenuVisualStyle(transparent: boolean): CSSProperties {
  return {
    ...getPanelVisualStyle(transparent),
    border: "1px solid var(--material-border, rgba(255,255,255,0.07))",
    boxShadow: "var(--material-menu-shadow, 0 18px 42px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.06))",
  };
}

/** Shared material for the chat header, pinned message and floating mini-player. */
export function getChatHeaderVisualStyle(transparent: boolean): CSSProperties {
  return {
    backgroundColor: "rgba(24, 24, 24, 0.72)",
    border: "1px solid var(--material-border, rgba(255,255,255,0.08))",
    boxShadow: "0 12px 30px rgba(0,0,0,0.22), inset 0 1px 0 rgba(255,255,255,0.055)",
    backdropFilter: "blur(16px) saturate(1.05)",
    WebkitBackdropFilter: "blur(16px) saturate(1.05)",
    ...getPanelVisualStyle(transparent),
  };
}
