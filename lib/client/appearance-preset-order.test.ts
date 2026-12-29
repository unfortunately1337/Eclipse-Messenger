import { expect, it } from "vitest";
import { appearancePresetOrder } from "./appearance-preset-order";

it("swaps the complementary green and purple choices without altering saved IDs or input", () => {
  const presets = ["none", "emerald", "ocean", "violet", "mono"].map(id => ({ id }));
  expect(appearancePresetOrder(presets, true).map(p => p.id)).toEqual(["none", "violet", "ocean", "emerald", "mono"]);
  expect(appearancePresetOrder(presets, false).map(p => p.id)).toEqual(["none", "emerald", "ocean", "violet", "mono"]);
  expect(presets.map(p => p.id)).toEqual(["none", "emerald", "ocean", "violet", "mono"]);
});
