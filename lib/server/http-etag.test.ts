import { expect, it } from "vitest";
import { matchesMediaEtag } from "./http-etag";
it("compares whole validators and supports weak GET/HEAD matches", () => {
  expect(matchesMediaEtag('"one", W/"two"', '"two"')).toBe(true);
  expect(matchesMediaEtag('"one", "two"', 'W/"two"')).toBe(true);
  expect(matchesMediaEtag('"prefix-two-suffix"', '"two"')).toBe(false);
  expect(matchesMediaEtag('*', '"two"')).toBe(true);
  expect(matchesMediaEtag(null, '"two"')).toBe(false);
});
