import type { ReactElement } from "react";
import { beforeEach, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({ current: vi.fn(), subject: vi.fn(), privacy: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/lib/server/prisma", () => ({ prisma: { user: { findFirst: fake.subject } } }));
vi.mock("@/lib/server/auth", () => ({ getCurrentUser: fake.current }));
vi.mock("@/lib/i18n/server", () => ({ getServerTranslation: async () => (s: string) => s }));
vi.mock("@/lib/server/privacy-settings", () => ({
  getPrivacyDisplayName: (_viewer: string, _subject: string, name: string) => name,
  getPrivacySettings: fake.privacy,
  shouldHideUsername: () => false,
}));
vi.mock("@/app/app/[username]/profile", () => ({ default: () => null }));
vi.mock("@/app/app/(chats)/components/gifts/GiftProvider", () => ({ GiftProvider: () => null }));

import PublicProfilePage from "./page";
import AppProfilePage from "@/app/app/[username]/page";

const publicPage = () => PublicProfilePage({ params: Promise.resolve({ link: "Example" }) });
const inAppPage = () => AppProfilePage({ params: Promise.resolve({ username: "Example" }) });
type ProfileProps = { profile?: object; balanceVisitorLink?: string; children?: ReactElement<ProfileProps> };
function view(result: ReactElement<ProfileProps>) {
  return result.props.children?.props ?? result.props;
}

beforeEach(() => {
  vi.resetAllMocks();
  fake.current.mockResolvedValue(null);
  fake.subject.mockResolvedValue({
    id: "subject", link: "example", displayName: "Example", createdAt: new Date("2026-03-01T10:00:00Z"),
    moonBalance: 17,
  });
  fake.privacy.mockResolvedValue({ allowProfileLink: true });
});

it("passes a scoped lookup link but never a wallet amount in either profile render", async () => {
  const anonymous = view(await publicPage());
  fake.current.mockResolvedValue({ id: "viewer" });
  const signedIn = view(await inAppPage());
  for (const props of [anonymous, signedIn]) {
    expect(props.balanceVisitorLink).toBe("example");
    expect(props.profile).toMatchObject({ id: "subject" });
    expect(props.profile).not.toHaveProperty("publicMoonBalance");
    expect(props.profile).not.toHaveProperty("moonBalance");
  }
});

it("does not instruct the owner to fetch a public amount", async () => {
  fake.current.mockResolvedValue({ id: "subject" });
  expect(view(await publicPage()).balanceVisitorLink).toBeUndefined();
  expect(view(await inAppPage()).balanceVisitorLink).toBeUndefined();
});

it("checks existing link and profile access before returning a visitor lookup link", async () => {
  fake.privacy.mockResolvedValue({ allowProfileLink: false });
  await expect(publicPage()).rejects.toThrow("NOT_FOUND");
  fake.current.mockResolvedValue({ id: "other-account" });
  await expect(inAppPage()).rejects.toThrow("NOT_FOUND");
  fake.subject.mockResolvedValue(null);
  await expect(publicPage()).rejects.toThrow("NOT_FOUND");
});
