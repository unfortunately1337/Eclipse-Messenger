import { artworkFallback } from "./server/artwork-fallback";
import { gunzipSync } from "node:zlib";
import { expect, it } from "vitest";
import { DEFAULT_ANIMATED_EMOJIS } from "./client/default-animated-emojis";
import { AVAILABLE_REACTIONS, isReactionAllowed, normalizeAllowedReactions } from "./reaction-policy";
import { emojiKey, gameAnimation, telemoji, telemojiName } from "./telemoji";
import { reactions } from "./telemoji-reactions";

function animation(name: string) {
  const data = JSON.parse(gunzipSync(artworkFallback("/telemoji/" + name + ".tgs")!.body as Uint8Array).toString());
  expect(data.op).toBeGreaterThan(data.ip);
  expect(data.layers.length).toBeGreaterThan(0);
}

it("keeps each Unicode emoji once and has local artwork for every entry", () => {
  const keys = new Set(DEFAULT_ANIMATED_EMOJIS.map(emojiKey));
  expect(keys.size).toBe(DEFAULT_ANIMATED_EMOJIS.length);
  for (const [emoji, name] of Object.entries(telemoji)) {
    expect(keys.has(emoji)).toBe(true);
    expect(name).toMatch(/^[a-f0-9-]+$/);
    expect(Boolean(artworkFallback("/telemoji/" + name + ".webp"))).toBe(true);
    animation(name);
  }
}, 20000);

it("uses the same animated choices in chat and in restricted communities", () => {
  expect(normalizeAllowedReactions(AVAILABLE_REACTIONS)).toEqual(AVAILABLE_REACTIONS);
  expect(isReactionAllowed(undefined, "👽")).toBe(false);
  expect(reactions["🤡"][0]).toBe(26);
  expect(reactions["❤️"][0]).toBe(4);
  for (const emoji of AVAILABLE_REACTIONS) {
    expect(telemojiName(emoji)).toBeTruthy();
    animation("effect-" + reactions[emoji][0]);
  }
});

it("draws stable results without picking a loading loop or isolated slot layer", () => {
  for (const [emoji, count] of Object.entries({"🎲":6,"🎯":6,"🏀":5,"⚽":5,"🎳":6,"🎰":64})) {
    const outcomes = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const result = gameAnimation(emoji, "msg-" + i)!;
      expect(gameAnimation(emoji + "\uFE0F", "msg-" + i)).toBe(result);
      outcomes.add(result);
    }
    expect(outcomes.size).toBe(count);
    for (const name of outcomes) {
      expect(name).toMatch(emoji === "🎰" ? /^slot-\d+$/ : /-[2-7]$/);
      if (emoji !== "🎰") expect(name.split("-")[0]).toBe(emoji.codePointAt(0)!.toString(16));
      animation(name);
    }
  }
  expect(DEFAULT_ANIMATED_EMOJIS.slice(-6)).toEqual(["🏀","⚽","🎲","🎰","🎯","🎳"]);
  for (const emoji of ["🤡","🎱","🏓","🪀","🏏"]) expect(gameAnimation(emoji, "msg")).toBeUndefined();
});
