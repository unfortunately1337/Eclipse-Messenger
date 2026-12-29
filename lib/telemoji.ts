import catalog from "./telemoji.json";

export const telemoji = catalog as Record<string, string>;
export const emojiKey = (emoji: string) => emoji.replaceAll("\uFE0F", "");
export const GAME_EMOJIS = ["🏀", "⚽", "🎲", "🎰", "🎯", "🎳"];
export function telemojiName(emoji: string) {
  const key = emojiKey(emoji);
  return !Object.hasOwn(telemoji, key) ? undefined : telemoji[key];
}
export function telemojiPreview(emoji: string) {
  const name = telemojiName(emoji);
  return name ? `/telemoji/${name}.webp` : undefined;
}

// Use the persisted, randomly generated message ID as the draw. No rerolls
// when a row remounts, a second device opens it, or history is decrypted.
export function gameAnimation(emoji: string, messageId: string) {
  const key = emojiKey(emoji);
  if (!GAME_EMOJIS.includes(key)) return;
  let hash = 2166136261;
  for (const char of messageId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  const draw = (hash ^ (hash >>> 13)) >>> 0;
  if (key === "🎰") return "slot-" + draw % 64;
  const code = key.codePointAt(0)!.toString(16);
  return code + "-" + (2 + draw % (key === "⚽" || key === "🏀" ? 5 : 6));
}
