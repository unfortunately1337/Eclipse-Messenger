import { expect, it } from "vitest";
import { getUiAccentTokensByPreset } from "./theme-accent";
import { normalizeLiveBackgroundSettings } from "./live-background";

it("migrates the removed neon preset to the standard theme", () => {
  expect(normalizeLiveBackgroundSettings({ neatPreset: "neon" }).neatPreset).toBe("none");
  expect(normalizeLiveBackgroundSettings({ neatPreset: "violet" }).neatPreset).toBe("violet");
});

it("uses purple at night and green by default in light mode", () => {
  expect(getUiAccentTokensByPreset("none", false)).toMatchObject({ solid: "#8052d9", contrast: "#ffffff" });
  expect(getUiAccentTokensByPreset("none", true)).toMatchObject({ solid: "#228855", contrast: "#ffffff" });
});

it("retains the selected colour when using the light appearance", () => {
  const standard = getUiAccentTokensByPreset("none", true);
  const ocean = getUiAccentTokensByPreset("ocean", true);
  const emerald = getUiAccentTokensByPreset("emerald", true);
  expect(ocean.solid).not.toBe(standard.solid);
  expect(emerald.solid).not.toBe(ocean.solid);
  expect(ocean.text).toBe(ocean.solid);
});
