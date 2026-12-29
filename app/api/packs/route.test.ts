import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ requireUserFromRequest: async () => ({ user: { id: "owner" } }) }));
vi.mock("@/lib/server/prisma", () => ({ prisma: { userImportedPack: { findMany: mocks.findMany } } }));
import { GET } from "./route";
it("returns account installation dates without substituting the artwork revision date", async () => {
  mocks.findMany.mockResolvedValue([{ createdAt: new Date("2026-11-21T00:00:00Z"), pack: {
    id: "pack-test", sourceName: "source", title: "New", kind: "emoji", count: 0, ready: true,
    updatedAt: new Date("2026-10-01T00:00:00Z"), items: [],
  } }]);
  const response = await GET(new NextRequest("http://localhost/api/packs"));
  expect((await response.json()).data.packs[0]).toMatchObject({ installedAt: "2026-11-21T00:00:00.000Z", revision: "2026-10-01T00:00:00.000Z" });
  expect(mocks.findMany.mock.calls[0][0]).toMatchObject({ where: { userId: "owner" }, orderBy: [{ createdAt: "desc" }, { packId: "asc" }] });
});
