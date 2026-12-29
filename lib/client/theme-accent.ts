import type { LiveBackgroundNeatPreset } from "./live-background";
import { customThemeTextColor, type CustomChatTheme } from "./custom-chat-theme";

export function getUiAccentTokensByPreset(preset: LiveBackgroundNeatPreset, light = false, custom?: CustomChatTheme | null) {
  if (custom) {
    const solid = custom.outgoingBottom;
    return { text: solid, solid, contrast: customThemeTextColor({ ...custom, outgoingTop: solid }), surface: `${solid}18`, surfaceStrong: `${solid}2e`, ring: `${solid}55`, glow: `${solid}22` };
  }
  if (light || preset === "none") {
    const colors: Record<LiveBackgroundNeatPreset, string> = { none: "#8052d9", neon: "#8052d9", emerald: "#228855", ocean: "#2585c2", midnight: "#5855c9", sunset: "#cb6826", aurora: "#168b7b", violet: "#9543ce", crimson: "#cf3d64", mono: "#667789", frost: "#258eae", lava: "#d44a3a" };
    const solid = preset === "none" && light ? "#228855" : colors[preset];
    return { text: light ? solid : "#c4adff", solid, contrast: "#ffffff", surface: `${solid}18`, surfaceStrong: `${solid}2e`, ring: `${solid}55`, glow: `${solid}22` };
  }

  switch (preset) {
    case "ocean":
    case "frost":
      return {
        text: "#a9ddff",
        solid: "#83c8ee",
        contrast: "#07151d",
        surface: "rgba(131, 200, 238, 0.16)",
        surfaceStrong: "rgba(131, 200, 238, 0.26)",
        ring: "rgba(131, 200, 238, 0.30)",
        glow: "rgba(131, 200, 238, 0.14)",
      };
    case "aurora":
    case "emerald":
      return {
        text: "#96efca",
        solid: "#75ddb3",
        contrast: "#071813",
        surface: "rgba(117, 221, 179, 0.15)",
        surfaceStrong: "rgba(117, 221, 179, 0.25)",
        ring: "rgba(117, 221, 179, 0.30)",
        glow: "rgba(117, 221, 179, 0.14)",
      };
    case "sunset":
    case "lava":
      return {
        text: "#ffc4a3",
        solid: "#f5aa83",
        contrast: "#1f1009",
        surface: "rgba(245, 170, 131, 0.15)",
        surfaceStrong: "rgba(245, 170, 131, 0.25)",
        ring: "rgba(245, 170, 131, 0.30)",
        glow: "rgba(245, 170, 131, 0.13)",
      };
    case "crimson":
      return {
        text: "#ffb3c2",
        solid: "#ee8aa3",
        contrast: "#210911",
        surface: "rgba(238, 138, 163, 0.15)",
        surfaceStrong: "rgba(238, 138, 163, 0.25)",
        ring: "rgba(238, 138, 163, 0.30)",
        glow: "rgba(238, 138, 163, 0.13)",
      };
    case "mono":
      return {
        text: "#d6dde7",
        solid: "#c9d0dc",
        contrast: "#11151b",
        surface: "rgba(201, 208, 220, 0.13)",
        surfaceStrong: "rgba(201, 208, 220, 0.22)",
        ring: "rgba(201, 208, 220, 0.26)",
        glow: "rgba(201, 208, 220, 0.10)",
      };
    case "violet":
      return { text: "#dec5ff", solid: "#b992f3", contrast: "#1c092d", surface: "#b992f326", surfaceStrong: "#b992f340", ring: "#b992f34d", glow: "#b992f324" };
    case "neon":
    case "midnight":
    default:
      return {
        text: "#b9c8ff",
        solid: "#9fb2ff",
        contrast: "#0b1020",
        surface: "rgba(159, 178, 255, 0.15)",
        surfaceStrong: "rgba(159, 178, 255, 0.25)",
        ring: "rgba(159, 178, 255, 0.30)",
        glow: "rgba(159, 178, 255, 0.13)",
      };
  }
}

