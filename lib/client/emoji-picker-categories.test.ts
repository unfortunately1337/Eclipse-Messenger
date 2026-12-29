import { expect, it } from "vitest";
import { DEFAULT_ANIMATED_EMOJIS } from "./default-animated-emojis";
import { createEmojiMatcher, emojiPickerGroup, sortPickerEmoji } from "./emoji-picker-categories";

it("groups the existing Default emoji and sorts them without dropping entries", () => {
  const entries = DEFAULT_ANIMATED_EMOJIS.map(emoji => ({ emoji }));
  const sorted = sortPickerEmoji(entries);
  expect(new Set(sorted)).toEqual(new Set(entries));
  expect(sortPickerEmoji([{ emoji: "😢" }, { emoji: "😀" }]).map(item => item.emoji)).toEqual(["😀", "😢"]);
  expect(emojiPickerGroup("😺")).toBe("animals");
  expect(emojiPickerGroup("🙈")).toBe("animals");
  expect(emojiPickerGroup("🐶")).toBe("animals");
  expect(emojiPickerGroup("👍🏿")).toBe("hands");
  expect(emojiPickerGroup("👋")).toBe("hands");
  expect(emojiPickerGroup("🦵")).toBe("hands");
  expect(emojiPickerGroup("👂")).toBe("hands");
  expect(emojiPickerGroup("🎨")).toBe("objects");
  expect(emojiPickerGroup("🎭")).toBe("objects");
  expect(emojiPickerGroup("🧑")).toBe("people");
  expect(emojiPickerGroup("🌧️")).toBe("weather");
  expect(emojiPickerGroup("🌻")).toBe("plants");
  expect(emojiPickerGroup("🎉")).toBe("celebrations");
  expect(emojiPickerGroup("🇯🇵")).toBe("flags");
});

it("matches moods and categories independently of the pack", () => {
  const joy = createEmojiMatcher("joy", "", "ru");
  const sad = createEmojiMatcher("sad", "", "ru");
  expect(joy("😹", "Cats")).toBe(true);
  expect(sad("😿", "Cats")).toBe(true);
  expect(sad("😹", "Cats")).toBe(false);
  expect(createEmojiMatcher("animals", "кот", "ru")("🐱", "Pets")).toBe(true);
  expect(createEmojiMatcher("flags", "япония", "ru")("🇯🇵")).toBe(true);
  expect(createEmojiMatcher("flags", "pets", "en")("😺", "Pets")).toBe(false);
  expect(createEmojiMatcher(null, "Pets", "en")("😺", "Pets")).toBe(true);
  expect(createEmojiMatcher(null, "слёзы", "ru")("😿")).toBe(true);
  expect(createEmojiMatcher("weather", "дождь", "ru")("🌧️")).toBe(true);
  expect(createEmojiMatcher("travel", "", "ru")("🌧️")).toBe(false);
  expect(createEmojiMatcher("people", "", "ru")("👋")).toBe(false);
});
