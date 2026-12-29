import { GAME_EMOJIS, emojiKey, telemoji } from "../telemoji";
import assets from "./inline-emoji-assets.json";
import { getTelegramEmojiGifUrl, TELEGRAM_COMPOSER_EMOJIS } from "./telegram-emoji-gifs";

const legacy = [...new Set(TELEGRAM_COMPOSER_EMOJIS)].filter(emoji => {
  const filename = getTelegramEmojiGifUrl(emoji)?.split("/").pop();
  return filename ? (assets as Record<string,{animated?:boolean}>)[filename]?.animated === true : false;
});

const unique = new Map([...Object.keys(telemoji), ...legacy].map(emoji => [emojiKey(emoji), emoji]));
for (const game of GAME_EMOJIS) unique.delete(game);
export const DEFAULT_ANIMATED_EMOJIS = [...unique.values(), ...GAME_EMOJIS];
