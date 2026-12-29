import { artworkFallback } from "./server/artwork-fallback";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { GIFTS, GIFT_TEXT_LIMIT, availableGiftByKind, giftExchangeValue, giftByKind, giftIssueLimit, profileGiftArt, giftFromOperation, isGreeting } from "./gifts";

describe("Moon gifts", () => {
  it("uses a unique stable key for each purchasable gift", () => {
    expect(new Set(GIFTS.map(gift => gift.kind)).size).toBe(GIFTS.length);
    expect(giftByKind("unknown")).toBeUndefined();
    expect(giftFromOperation(null)).toBeUndefined();
    expect(giftFromOperation("twilight_wings")).toBeUndefined();
  });

  it("lists ginger-cookie as a numbered collectible for 250 moons", () => {
    const cookie = availableGiftByKind("ginger-cookie")!;
    expect(cookie).toMatchObject({ price: 250, unique: true });
    expect(giftIssueLimit(cookie)).toBe(75000);
  });

  it("publishes the new catalog ordered by price", () => {
    expect(GIFTS.map(({kind, price}) => [kind, price])).toEqual([["bear",15],["chocolate-heart",25],["hammer",35],["cake",50],["rocket",75],["pink-bouquet",100],["box",100],["ring",150],["shark",200],["ginger-cookie",250],["cybertruck",350],["frog",500],["golden-toilet",750],["kitten",1000],["hockey-mask",1500],["cigar",1500],["spark-midnight",5000],["spark-crimson",5000]]);
    expect(giftIssueLimit(availableGiftByKind("kitten")!)).toBe(1250);
    expect(availableGiftByKind("kitten")).toMatchObject({ price: 1000, unique: true });
    expect(giftIssueLimit(availableGiftByKind("hockey-mask")!)).toBe(1500);
    expect(giftIssueLimit(availableGiftByKind("cigar")!)).toBe(2000);
    expect(giftIssueLimit(availableGiftByKind("spark-midnight")!)).toBe(2500);
    expect(giftIssueLimit(availableGiftByKind("spark-crimson")!)).toBe(2500);
  });

  it.each([["heart", 15], ["rose", 35], ["crown", 250]] as const)(
    "preserves historical %s (%i moons) but rejects it for new orders", (oldKind, price) => {
      expect(availableGiftByKind(oldKind)).toBeUndefined();
      expect(giftFromOperation("exchange:" + oldKind + ":old")?.kind).toBe(oldKind);
      expect(giftByKind(oldKind)?.price).toBe(price);
      for (const ext of ["tgs", "webp"]) expect(artworkFallback("/gifts/" + oldKind + "." + ext)).toBeTruthy();
    },
  );

  it.each([["heart", "chocolate-heart"], ["rose", "pink-bouquet"], ["crown", "frog"]] as const)("uses current art for historical %s in profiles only", (oldKind, replacement) => {
    const old = giftByKind(oldKind)!;
    expect(profileGiftArt(old)?.kind).toBe(replacement);
    expect(giftFromOperation("gift:" + oldKind + ":id")?.kind).toBe(oldKind);
    expect(profileGiftArt(availableGiftByKind("bear")!)).toBe(availableGiftByKind("bear"));
  });

  it("rounds exchange credits down to whole moons", () => {
    expect(giftExchangeValue(15)).toBe(13);
    expect(giftExchangeValue(100)).toBe(90);
  });

  it.each(GIFTS)("includes the animated sticker and its reduced-motion poster for $kind", gift => {
    expect(gift.price).toBeGreaterThan(0);
    expect(Number.isSafeInteger(gift.price)).toBe(true);
    expect(giftFromOperation(`gift:${gift.kind}:id`)).toEqual(gift);
    const file = (ext: string) => Buffer.from(artworkFallback("/gifts/" + gift.kind + "." + ext)!.body);
    const compressed = file("tgs");
    expect(compressed.length).toBeLessThanOrEqual(65536);
    const animation = JSON.parse(gunzipSync(compressed).toString("utf8"));
    expect(animation).toMatchObject({ w: 256, h: 256 });
    // Real Telegram files can contain nested vector compositions, never external images.
    for (const asset of animation.assets) {
      expect(Array.isArray(asset.layers)).toBe(true);
      expect(asset).not.toHaveProperty("p");
    }
    expect(animation.layers.length).toBeGreaterThan(0);
    expect(animation.op).toBeGreaterThan(animation.ip);
    expect(animation.fr).toBeGreaterThan(0);
    expect((animation.op - animation.ip) / animation.fr).toBeLessThanOrEqual(3);
    expect(JSON.stringify([animation.layers, animation.assets])).toContain('"a":1');
    expect(file("webp").toString()).toContain("<svg");
  });

  it("accepts personal text within the limit and rejects blank or invalid notes", () => {
    expect(isGreeting("С праздником! 💜")).toBe(true);
    expect(isGreeting("a".repeat(GIFT_TEXT_LIMIT))).toBe(true);
    for (const bad of [null, "", "   ", "a\0b", {}, "a".repeat(GIFT_TEXT_LIMIT + 1)]) {
      expect(isGreeting(bad)).toBe(false);
    }
  });
});
