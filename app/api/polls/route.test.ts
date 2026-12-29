import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ query: vi.fn(), insert: vi.fn(), access: vi.fn(), votes: vi.fn(), remove: vi.fn(), upsert: vi.fn() }));
vi.mock("@/lib/server/prisma", () => ({ prisma: {
  $queryRaw: mocks.query,
  conversationParticipant: { findFirst: mocks.access, findMany: vi.fn().mockResolvedValue([]) },
  pollVote: { createMany: mocks.insert, findMany: mocks.votes, deleteMany: mocks.remove, upsert: mocks.upsert },
} }));
vi.mock("@/lib/server/auth", () => ({ requireUserFromRequest: vi.fn().mockResolvedValue({ user: { id: "reader" } }) }));
vi.mock("@/lib/server/csrf", () => ({ verifyCsrf: vi.fn(), ensureCsrfCookie: vi.fn() }));
vi.mock("@/lib/server/realtime", () => ({ triggerRealtimeEvent: vi.fn(), userPrivateChannel: (id: string) => id }));
import { POST } from "./route";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.query.mockResolvedValue([{ id: "poll", conversationId: "chat" }]);
  mocks.access.mockResolvedValue({ id: "participant" });
  mocks.votes.mockResolvedValue([{ userId: "reader", optionIdx: 1 }]);
  mocks.remove.mockResolvedValue({ count: 1 });
  mocks.upsert.mockResolvedValue({});
});
const vote = (optionIdx: number | null) => POST(new NextRequest("http://localhost/api/polls", { method: "POST", body: JSON.stringify({ messageId: "poll", optionIdx }) }));

it("repeating an option keeps the vote and returns anonymous counts", async () => {
  const response = await vote(1);
  expect(response.status).toBe(200);
  expect(mocks.remove).not.toHaveBeenCalled();
  expect(mocks.upsert).toHaveBeenCalledOnce();
  const text = await response.text();
  expect(text).toContain('"totalVotes":1');
  expect(text).not.toContain("reader");
});
it("explicitly retracts only the requesting participant's vote", async () => {
  expect((await vote(null)).status).toBe(200);
  expect(mocks.remove).toHaveBeenCalledWith({ where: { messageId: "poll", userId: "reader" } });
  expect(mocks.upsert).not.toHaveBeenCalled();
});
it("rejects outsiders before changing any votes", async () => {
  mocks.access.mockResolvedValue(null);
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await vote(null)).status).toBe(403);
  expect(mocks.remove).not.toHaveBeenCalled();
});

function rules(multiple = true, allowChange = true, expiresAt: string | null = null) {
  mocks.query.mockResolvedValue([{ id: "poll", conversationId: "chat", pollRules: { count: 3, multiple, allowChange, expiresAt } }]);
}

it("counts people once and each selected option once", async () => {
  rules();
  mocks.votes.mockResolvedValue([{ userId: "reader", optionIdx: -5 }, { userId: "other", optionIdx: 2 }]);
  const response = await vote(-5);
  expect(response.status).toBe(200);
  const text = await response.text();
  expect(text).toContain('"totalVotes":2');
  expect(text).toContain('"optionCounts":{"0":1,"2":2}');
  expect(text).toContain('"userVotedOptionIdx":-5');
});

it("keeps the first ballot when another device votes in a locked poll", async () => {
  rules(true, false);
  mocks.insert.mockResolvedValue({count: 0});
  expect(await (await vote(-5)).text()).toContain('"userVotedOptionIdx":1');
  expect((await vote(null)).status).toBe(409);
  expect(mocks.upsert).not.toHaveBeenCalled();
  expect(mocks.remove).not.toHaveBeenCalled();
});

it("rejects expired, out-of-range and disallowed multiple selections", async () => {
  rules(false);
  expect((await vote(-3)).status).toBe(400);
  expect((await vote(3)).status).toBe(400);
  rules(true, true, "2020-01-01T00:00:00Z");
  expect((await vote(1)).status).toBe(409);
  expect(mocks.upsert).not.toHaveBeenCalled();
});
