// The original IDs are part of saved story overlays. Keep the primary faces,
// and give system-only faces their own texture even where the OS falls back.
// Outfit is Latin-only in the app; its rounded Cyrillic fallback is self-hosted.
export const STORY_FONTS = [
  { id: "tiktok", label: "Обычный", family: '"TikTok Sans", Arial, sans-serif', weight: 600, tracking: "normal" },
  { id: "inter", label: "Inter", family: 'Inter, Arial, sans-serif', weight: 600, tracking: "-0.012em" },
  { id: "roboto", label: "Roboto", family: 'Roboto, Arial, sans-serif', weight: 500, tracking: "normal" },
  { id: "outfit", label: "Outfit", family: 'Outfit, Nunito, "Century Gothic", sans-serif', weight: 600, tracking: "0.025em" },
  { id: "nunito", label: "Nunito", family: 'Nunito, "Arial Rounded MT Bold", sans-serif', weight: 800, tracking: "normal" },
  { id: "arial", label: "Arial", family: 'Arial, Helvetica, Roboto, sans-serif', weight: 700, tracking: "normal" },
  { id: "georgia", label: "Georgia", family: 'Georgia, "Noto Serif", "DejaVu Serif", serif', weight: 400, tracking: "0.012em" },
  { id: "times", label: "Times", family: '"Times New Roman", Times, "Liberation Serif", serif', weight: 400, tracking: "-0.02em" },
  { id: "mono", label: "Моно", family: '"Courier New", Courier, "Liberation Mono", monospace', weight: 400, tracking: "0.03em" },
  { id: "verdana", label: "Verdana", family: 'Verdana, Geneva, Inter, sans-serif', weight: 500, tracking: "0.065em" },
  { id: "trebuchet", label: "Trebuchet", family: '"Trebuchet MS", "Gill Sans", Nunito, sans-serif', weight: 700, tracking: "0.045em" },
  { id: "tahoma", label: "Tahoma", family: 'Tahoma, Verdana, Inter, sans-serif', weight: 500, tracking: "-0.035em" },
] as const;
export type StoryFont = (typeof STORY_FONTS)[number]["id"];

export function normalizeStoryFont(value: unknown): StoryFont {
  return STORY_FONTS.find(font => font.id === value)?.id ?? "tiktok";
}

export function storyFontStyle(value: unknown) {
  const font = STORY_FONTS.find(font => font.id === value) ?? STORY_FONTS[0];
  return { fontFamily: font.family, fontWeight: font.weight, letterSpacing: font.tracking };
}
