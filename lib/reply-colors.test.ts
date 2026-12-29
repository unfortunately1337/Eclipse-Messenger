import { expect, it } from "vitest";
import { getReplyLineColor } from "./reply-colors";
it("uses the selected accent for every reply surface", () => {
  for (const surface of ["#ffffff", "#212121", "linear-gradient(180deg,#7c3aed,#4c1d95)"]) {
    expect(getReplyLineColor(surface)).toBe("var(--ui-accent-solid, #8052d9)");
  }
});
it("ignores saved independent line colours", () => {
  expect(getReplyLineColor("#212121", "#ffffff")).toBe(getReplyLineColor("#ffffff", "#212121"));
});
