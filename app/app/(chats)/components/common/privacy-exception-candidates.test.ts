import { describe, expect, it } from "vitest";
import { matchingPrivacyExceptionCandidates, privacyExceptionCandidates, visibleSavedPrivacyExceptions, type PrivacyAcquaintance } from "./privacy-exception-candidates";

const person = (id: string, displayName: string, link: string, alias?: string): PrivacyAcquaintance => ({
  id, displayName, link, alias, avatarUrl: null,
});

const candidates = privacyExceptionCandidates([
  person("contact", "Мария Петрова", "maria", "Маша"),
  person("direct", "Alex Lopez", "alex.chat"),
  person("private", "Private User", ""),
  person("self", "Me", "me"),
  person("direct", "Duplicate Alex", "duplicate"),
], "self");

describe("privacy exception candidates", () => {
  it("includes contacts and direct peers once and keeps selected peers out of results", () => {
    expect(candidates.map(user => user.id)).toEqual(["contact", "direct", "private"]);
    expect(matchingPrivacyExceptionCandidates(candidates, ["contact"], "").map(user => user.id)).toEqual(["direct", "private"]);
  });

  it("matches aliases, original display names, and normalized authorized usernames", () => {
    const ids = (q: string) => matchingPrivacyExceptionCandidates(candidates, [], q).map(user => user.id);
    expect(ids(" МАША ")).toEqual(["contact"]);
    expect(ids("ПЕТРОВА")).toEqual(["contact"]);
    expect(ids("LOPEZ")).toEqual(["direct"]);
    expect(ids(" @@AlEx.CHAT ")).toEqual(["direct"]);
    expect(ids("@private")).toEqual([]);
    expect(ids("Private User")).toEqual(["private"]);
    expect(ids("directory-stranger")).toEqual([]);
  });

  it("preserves saved identities without reviving unavailable or hidden handles", () => {
    const saved = [person("contact", "Previous name", "previous"), person("old", "Old exception", "old_handle"),
      person("private", "Private User", "not-public"), person("self", "Me", "me"), person("old", "Duplicate", "duplicate")];
    expect(visibleSavedPrivacyExceptions(saved, candidates, "self").map(({ id, displayName, link }) => [id, displayName, link])).toEqual([
      ["contact", "Маша", "maria"], ["old", "Old exception", ""], ["private", "Private User", ""],
    ]);
  });
});
