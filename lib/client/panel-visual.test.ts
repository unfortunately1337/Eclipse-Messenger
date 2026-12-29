import { expect, it } from "vitest";
import { normalizeLiveBackgroundSettings } from "./live-background";
import { getPanelVisualStyle } from "./panel-visual";

it("preserves the visual preference independently of the message theme", () => {
  expect(normalizeLiveBackgroundSettings({ neatPreset: "crimson", transparentVisual: false }).transparentVisual).toBe(false);
  expect(normalizeLiveBackgroundSettings({ neatPreset: "none", transparentVisual: true }).transparentVisual).toBe(true);
  expect(normalizeLiveBackgroundSettings({ messageThemeEnabled: false }).transparentVisual).toBe(true);
});
it("uses an opaque grey fill and disables both blur properties when turned off", () => {
  expect(getPanelVisualStyle(false)).toMatchObject({ backgroundColor: "var(--material-panel-solid, #1c1c1e)", backgroundImage: "none", backdropFilter: "none", WebkitBackdropFilter: "none" });
  expect(getPanelVisualStyle(true)).toMatchObject({ backgroundColor: "var(--material-panel-glass, rgba(24, 24, 28, 0.92))", backgroundImage: "var(--material-glass-sheen, none)", backdropFilter: "var(--material-glass-filter, blur(8px) saturate(1.05))" });
});
