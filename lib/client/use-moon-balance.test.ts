import { expect, it, vi } from "vitest";
import { moonVisitorLink, ownsProfileWalletView, profileMoonAmount } from "./use-moon-balance";

vi.mock("./http", () => ({ apiRequest: vi.fn() }));

it("only associates the private wallet with the active account's requested profile", () => {
  const self = { id: "fixture-self", link: "self", secondaryLinks: ["alias"] };
  expect(ownsProfileWalletView(self.id, self, { kind: "direct", link: "@SELF" })).toBe(self.id);
  expect(ownsProfileWalletView(self.id, self, { kind: "direct", link: "alias" })).toBe(self.id);
  expect(ownsProfileWalletView(self.id, self, { kind: "direct", link: "another-profile" })).toBeUndefined();
  expect(ownsProfileWalletView(self.id, self, { kind: "group", link: "self" })).toBeUndefined();
  expect(ownsProfileWalletView("new-account", self, { kind: "direct", link: "self" })).toBeUndefined();
  expect(ownsProfileWalletView(undefined, self, { kind: "direct", link: "self" })).toBeUndefined();
  expect(ownsProfileWalletView(self.id, self, null)).toBeUndefined();
});

it("formats only a finite positive integer from the verified wallet", () => {
  expect(profileMoonAmount(125)).toBe(125);
  for (const invalid of [null, 0, -5, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    expect(profileMoonAmount(invalid)).toBeNull();
  }
});

it("restricts visitor lookups to a confirmed viewer and the current foreign profile target", () => {
  const profile = { id: "guest-user", link: "guest", secondaryLinks: ["alias"] };
  expect(moonVisitorLink("viewer", profile, { kind: "direct", link: "guest" })).toBe("guest");
  expect(moonVisitorLink("viewer", profile, { kind: "direct", link: "alias" })).toBe("alias");
  expect(moonVisitorLink("viewer", profile, { kind: "direct", link: "elsewhere" })).toBeUndefined();
  expect(moonVisitorLink("viewer", profile, { kind: "group", link: "guest" })).toBeUndefined();
  expect(moonVisitorLink(profile.id, profile, { kind: "direct", link: "guest" })).toBeUndefined();
  expect(moonVisitorLink(undefined, profile, { kind: "direct", link: "guest" })).toBeUndefined();
});
