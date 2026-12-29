import { expect, it } from "vitest";
import {
  buildInitials, generateDefaultAvatarDataUrl, generateDefaultBannerDataUrl,
  pickInitialsPalette, readDefaultAvatarPalette,
} from "./default-avatar";

it("uses the first letter of each of up to two words", () => {
  expect(buildInitials("Sofia")).toBe("S");
  expect(buildInitials("  иван   петров ")).toBe("ИП");
  expect(buildInitials("Новости Eclipse сегодня")).toBe("Н" + "E");
  expect(buildInitials("🚀")).toBe("🚀");
});

it("keeps the original gradient for saved and newly generated avatars", () => {
  for (const name of ["Саша", "Иван Петров"]) {
    const url = generateDefaultAvatarDataUrl(name, "user");
    const legacy = url.replace(/font-size%3D%22(120|144)%22/, "font-size%3D%22118%22");
    expect(legacy).not.toEqual(url);
    for (const src of [url, legacy]) {
      expect(readDefaultAvatarPalette(src)).toEqual(pickInitialsPalette(name, "user"));
    }
  }
  expect(readDefaultAvatarPalette(generateDefaultBannerDataUrl("Саша", "user"))).toBeNull();
  expect(readDefaultAvatarPalette("/media/photo.jpg")).toBeNull();
});
