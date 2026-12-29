import { describe, expect, it } from "vitest";
import { insertStoryCaptionEmoji, singleStoryEmoji, storyColorToHsv, storyHsvToColor } from "./story-editor";
import { STORY_FONTS, storyFontStyle } from "./story-fonts";
import { STORY_MAX_CAPTION_LENGTH } from "./story-limits";
import { normalizeStoryOverlay, parseStoryOverlay, stringifyStoryOverlay } from "./story-overlay";

describe("story editor overlays", () => {
  it("keeps the composition coordinate space and strokes across publication", () => {
    const viewport = { width: 393, height: 852 };
    const strokes = [{ id: "pencil", color: "#ff0000", width: 6, points: [{ x: .2, y: .3 }, { x: .8, y: .7 }] }];
    const published = parseStoryOverlay(stringifyStoryOverlay({ viewport, strokes }));
    expect(published?.viewport).toEqual(viewport);
    expect(published?.strokes).toEqual(strokes);
    expect(normalizeStoryOverlay({ viewport: { width: 0, height: Infinity } }).viewport).toBeUndefined();
    expect(normalizeStoryOverlay({ strokes }).viewport).toBeUndefined();
  });
  it("recognizes a single composed emoji", () => {
    for (const value of ["❤️", "👨‍👩‍👧‍👦", "👍🏽", "🇷🇺", "1️⃣"]) expect(singleStoryEmoji(value)).toBe(value);
    for (const value of ["😀🔥", "hello", "😀 text", ""]) expect(singleStoryEmoji(value)).toBeNull();
  });
  it("preserves emoji layers across publication serialization", () => {
    const overlay = normalizeStoryOverlay({ texts: [{ id: "emoji", kind: "emoji", text: "🔥", x: .4, y: .6, size: 64 }] });
    expect(parseStoryOverlay(stringifyStoryOverlay(overlay))?.texts[0]).toMatchObject({ kind: "emoji", text: "🔥", x: .4, y: .6 });
  });
  it("preserves a sticker reference and poster across publication without accepting arbitrary URLs", () => {
    const preview = "data:image/jpeg;base64,AA==";
    const sticker = { id: "sticker", kind: "sticker", text: "tg-0123456789abcdef01234567", x: .3, y: .4, size: 120 };
    const saved = parseStoryOverlay(stringifyStoryOverlay({ preview, texts: [
      sticker, { ...sticker, id: "invalid", text: "https://example.com/sticker.webp" },
    ] }));
    expect(saved?.preview).toBe(preview);
    expect(saved?.texts).toHaveLength(1);
    expect(saved?.texts[0]).toMatchObject(sticker);
    expect(normalizeStoryOverlay({ preview: "data:image/svg+xml;base64,AA==" }).preview).toBeUndefined();
  });
  it("preserves chosen fonts and expanded text and emoji sizes after publication", () => {
    const overlay = normalizeStoryOverlay({ texts: [
      { id: "small", text: "Мелкий текст", font: "georgia", size: 8 },
      { id: "large", text: "Big text", font: "tiktok", size: 384 },
      { id: "emoji", kind: "emoji", text: "🔥", size: 384 },
      { id: "legacy", text: "Legacy", font: "untrusted-font" },
    ] });
    const published = parseStoryOverlay(stringifyStoryOverlay(overlay));
    expect(published?.texts).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "small", font: "georgia", size: 8 }),
      expect.objectContaining({ id: "large", font: "tiktok", size: 384 }),
      expect.objectContaining({ id: "emoji", kind: "emoji", size: 384 }),
      expect.objectContaining({ id: "legacy", font: "tiktok" }),
    ]));
  });
  it("keeps all selectable styles through serialization, including the legacy default", () => {
    const texts = STORY_FONTS.map(({ id }) => ({ id, text: "Aa Кирилл", font: id }));
    const published = parseStoryOverlay(stringifyStoryOverlay({ texts }));
    expect(published?.texts.map(layer => layer.font)).toEqual(STORY_FONTS.map(font => font.id));
    expect(new Set(published?.texts.map(layer => JSON.stringify(storyFontStyle(layer.font)))).size).toBe(STORY_FONTS.length);
    expect(storyFontStyle(undefined)).toEqual(storyFontStyle("tiktok"));
    expect(storyFontStyle("outfit").fontFamily).toContain("Nunito");
  });
  it("inserts Unicode at the UTF-16 caret or replaces the selection intact", () => {
    expect(insertStoryCaptionEmoji("left right", "❤️", 4, 4)).toMatchObject({ value: "left❤️ right", caret: 6 });
    expect(insertStoryCaptionEmoji("abcdef", "🇻🇳", 4, 2)).toMatchObject({ value: "ab🇻🇳ef", caret: 6 });
    expect(insertStoryCaptionEmoji("A👨‍👩‍👧‍👦B", "🔥", 2, 2)?.value).toBe("A👨‍👩‍👧‍👦🔥B");
    expect(insertStoryCaptionEmoji("A👨‍👩‍👧‍👦B", "🔥", 2, 4)?.value).toBe("A🔥B");
    expect(insertStoryCaptionEmoji("AáZ", "😀", 2, 4)?.value).toBe("A😀");
    expect(insertStoryCaptionEmoji("A", ":custom-pack:", 1, 1)).toBeNull();
  });
  it("honors the server caption limit without trimming neighbors or splitting emoji", () => {
    const full = "a".repeat(STORY_MAX_CAPTION_LENGTH);
    const family = "👨‍👩‍👧‍👦";
    expect(insertStoryCaptionEmoji(full, family, 1, 1)).toBeNull();
    expect(insertStoryCaptionEmoji(full, family, 10, 10 + family.length - 1)).toBeNull();
    expect(insertStoryCaptionEmoji(full, family, 10, 10 + family.length)?.value.length).toBe(STORY_MAX_CAPTION_LENGTH);
  });
  it("round trips custom colors including gray, black and hue boundary", () => {
    for (const color of ["#ffffff", "#000000", "#808080", "#ff0000", "#3399cc", "#ab19ef"]) {
      const hsv = storyColorToHsv(color);
      expect(storyHsvToColor(hsv.h, hsv.s, hsv.v)).toBe(color);
    }
    expect(storyHsvToColor(360, 1, 1)).toBe("#ff0000");
  });
});
