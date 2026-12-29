import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const fake = vi.hoisted(() => ({ after: [] as Array<() => unknown> }));
vi.mock("next/server", async importOriginal => ({
  ...await importOriginal<typeof import("next/server")>(),
  after: (run: () => unknown) => { fake.after.push(run); },
}));
vi.mock("@/lib/server/auth", () => ({
  requireUserFromRequest: async (req: NextRequest) => {
    const id = req.headers.get("x-gift-fixture-user");
    if (!id?.startsWith("eclipsegiftfixture")) throw new Error("Missing synthetic user");
    const { prisma } = await import("@/lib/server/prisma");
    const user = await prisma.user.findUniqueOrThrow({ where: { id } });
    return { user, sessionId: "fixture", sessionData: {} };
  },
}));
vi.mock("@/lib/server/csrf", () => ({ ensureCsrfCookie: vi.fn(), verifyCsrf: vi.fn() }));

const enabled = process.env.RUN_GIFT_DB_FIXTURE === "1";
if (enabled) {
  const db = new URL(process.env.DATABASE_URL ?? "postgres://invalid");
  const redis = new URL(process.env.REDIS_URL ?? "redis://invalid");
  if (db.hostname !== "127.0.0.1" || db.port !== "55489" || db.pathname !== "/eclipse_fixture" ||
      redis.hostname !== "127.0.0.1" || redis.port !== "56389") throw new Error("Requires specifically isolated gift fixture containers");
}

it.skipIf(!enabled)("commits one ledger debit + gift + receipt atomically; both clients can reopen, and rejection rolls everything back", async () => {
  const { prisma } = await import("@/lib/server/prisma");
  const { default: Redis } = await import("ioredis");
  const redis = new Redis(process.env.REDIS_URL!);
  const gifts = await import("./route");
  const wallet = await import("../moons/route");
  const direct = await import("../../chats/[link]/route");
  const { getChatListPayload } = await import("@/lib/server/chat-list");
  const suffix = randomUUID().replaceAll("-", "").slice(0, 7);
  const makeUser = (role: string, balance = 0) => {
    const link = "gift" + role + suffix;
    return prisma.user.create({ data: {
      id: "eclipsegiftfixture" + link, link, email: link + "@eclipse.invalid",
      displayName: role, passwordHash: "fixture", moonBalance: balance, verified: true,
    } });
  };
  const sender = await makeUser("sender", 200), receiver = await makeUser("receiver"), other = await makeUser("other");
  const request = (id: string, path: string, method: "GET" | "POST" | "PATCH" = "GET", data?: object) =>
    new NextRequest("https://eclipse.test" + path, { method,
      headers: { "x-gift-fixture-user": id, "Content-Type": "application/json" },
      body: data ? JSON.stringify(data) : undefined,
    });
  const flush = async () => { await Promise.all(fake.after.splice(0).map(run => run())); };
  const order = { kind: "chocolate-heart", recipientId: receiver.id, expectedPrice: 25, greeting: "Fixture", hideSender: true, requestId: randomUUID() };
  const balances = async (id: string) => (await (await wallet.GET(request(id, "/api/settings/moons"))).json()).data.balance;
  const detail = async (id: string, query = "") => (await (await gifts.GET(request(id, "/api/settings/gifts" + query))).json()).data;
  const history = async (id: string, peer: string, exact?: string) => {
    const res = await direct.GET(request(id, "/api/chats/" + peer + "?chatType=direct" + (exact ? "&messageId=" + encodeURIComponent(exact) : "")),
      { params: Promise.resolve({ link: peer }) });
    expect(res.status).toBe(200);
    return (await res.json()).data.messages;
  };
  const events = async (id: string) => (await redis.xrange("realtime:v1:user:" + id, "-", "+"))
    .map(([, row]) => JSON.parse(row[row.indexOf("event") + 1]));
  try {
    await prisma.$executeRawUnsafe(`CREATE FUNCTION eclipse_gift_fixture_fail_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW."id" LIKE 'gift:%' THEN RAISE EXCEPTION 'fixture receipt write failed'; END IF; RETURN NEW; END $$`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER eclipse_gift_fixture_fail_receipt BEFORE INSERT ON "Message"
      FOR EACH ROW EXECUTE FUNCTION eclipse_gift_fixture_fail_receipt()`);
    const rejected = await gifts.POST(request(sender.id, "/api/settings/gifts", "POST", order));
    expect(rejected.status).toBe(500);
    expect(await balances(sender.id)).toBe(200);
    expect(await prisma.moonGift.count({ where: { senderId: sender.id } })).toBe(0);
    expect(await prisma.moonOperation.count({ where: { userId: sender.id, amount: { lt: 0 } } })).toBe(0);
    expect(fake.after).toHaveLength(0);
    await prisma.$executeRawUnsafe('DROP TRIGGER eclipse_gift_fixture_fail_receipt ON "Message"');
    await prisma.$executeRawUnsafe("DROP FUNCTION eclipse_gift_fixture_fail_receipt()");

    const both = await Promise.all([0, 1].map(() => gifts.POST(request(sender.id, "/api/settings/gifts", "POST", order))));
    const [a, b] = await Promise.all(both.map(async res => {
      expect(res.status).toBe(200);
      return (await res.json()).data;
    }));
    expect(a.id).toBe(b.id);
    expect([a, b].filter(row => row.replay)).toHaveLength(1);
    expect(await prisma.moonGift.count({ where: { senderId: sender.id } })).toBe(1);
    expect(await balances(sender.id)).toBe(175);
    expect(a.wallet).toMatchObject({ userId: sender.id, balance: 175, revision: expect.stringMatching(/^\d+$/) });
    expect(a.wallet).toEqual(b.wallet);
    expect(await balances(receiver.id)).toBe(0);
    expect(await prisma.message.count({ where: { id: a.message.id } })).toBe(1);
    expect(await prisma.moonOperation.count({ where: { userId: sender.id, amount: -25 } })).toBe(1);
    expect((await (await wallet.GET(request(sender.id, "/api/settings/moons?history=debits"))).json()).data.operations)
      .toMatchObject([{ reason: "gift:chocolate-heart:" + a.id, recipientName: receiver.displayName }]);
    for (const [owner, peer] of [[sender, receiver], [receiver, sender]]) {
      const match = { id: a.message.id, systemPayload: { eventType: "gift", metadata: { gift: { id: a.id, kind: order.kind, price: 25 } } } };
      expect(await history(owner.id, peer.link)).toMatchObject([match]);
      expect(await history(owner.id, peer.link, a.message.id)).toMatchObject([match]);
    }
    await flush();
    for (const [owner, peer] of [[sender, receiver], [receiver, sender]]) {
      const page = await getChatListPayload(owner.id, 20, null);
      expect(page.chats.find(row => row.chatType === "direct" && row.peerId === peer.id))
        .toMatchObject({ systemPayload: { eventType: "gift", metadata: { gift: { id: a.id } } } });
    }
    for (const owner of [sender, receiver]) {
      const pushed = (await events(owner.id)).filter(event => event.name === "message:new");
      expect(pushed).toHaveLength(1);
      expect(pushed[0].data.id).toBe(a.message.id);
      if (owner.id === sender.id) {
        expect(pushed[0].data.wallet).toEqual(a.wallet);
        expect(pushed[0].data).not.toHaveProperty("collectionGift");
      } else {
        expect(pushed[0].data).not.toHaveProperty("wallet");
        expect(pushed[0].data.collectionGift).toMatchObject({ id: a.id, hideSender: true, displayed: true, greeting: "Fixture" });
      }
    }
    expect(await events(other.id)).toHaveLength(0);
    expect((await detail(receiver.id)).items).toMatchObject([{ id: a.id, hideSender: true }]);
    const publicItem = (await detail(other.id, "?profileId=" + receiver.id)).items[0];
    expect(publicItem).not.toHaveProperty("senderLink");
    expect(publicItem).not.toHaveProperty("senderName");
    expect(publicItem).not.toHaveProperty("greeting");

    const exchange = { exchange: true, giftId: a.id };
    expect((await gifts.PATCH(request(other.id, "/api/settings/gifts", "PATCH", exchange))).status).toBe(404);
    const converted = await Promise.all([0, 1].map(() => gifts.PATCH(request(receiver.id, "/api/settings/gifts", "PATCH", exchange))));
    expect(converted.map(row => row.status).sort()).toEqual([200, 409]);
    expect(await balances(receiver.id)).toBe(22);
    const convertedData = (await converted.find(res => res.status === 200)!.json()).data;
    expect(convertedData.wallet).toMatchObject({ userId: receiver.id, balance: 22, revision: expect.stringMatching(/^\d+$/) });
    expect(await prisma.moonOperation.count({ where: { userId: receiver.id, amount: 22 } })).toBe(1);
    expect((await detail(receiver.id)).items).toHaveLength(0);
    expect((await detail(receiver.id, "?giftId=" + a.id)).items).toMatchObject([{ id: a.id, displayed: false, exchangedMoons: 22 }]);
    expect(await history(sender.id, receiver.link)).toMatchObject([{ id: a.message.id }]);
    expect(await history(receiver.id, sender.link)).toMatchObject([{ id: a.message.id }]);
    await flush();
    const receiverUpdates = (await events(receiver.id)).filter(event => event.name === "gifts:changed");
    expect(receiverUpdates).toHaveLength(1);
    expect(receiverUpdates[0].data.wallet).toEqual(convertedData.wallet);
    expect((await events(sender.id)).filter(event => event.name === "gifts:changed")).toHaveLength(0);
  } finally {
    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS eclipse_gift_fixture_fail_receipt ON "Message"');
    await prisma.$executeRawUnsafe("DROP FUNCTION IF EXISTS eclipse_gift_fixture_fail_receipt()");
    const ids = [sender.id, receiver.id, other.id];
    await prisma.conversation.deleteMany({ where: { participants: { some: { userId: { in: ids } }, every: { userId: { in: ids } } } } });
    await prisma.user.deleteMany({ where: { id: { in: ids }, email: { endsWith: "@eclipse.invalid" } } });
    redis.disconnect();
    await prisma.$disconnect();
  }
}, 30_000);

it.skipIf(!enabled)("purchases explicitly for authenticated Saved only, preserves encrypted notes and atomically rolls back failure", async () => {
  const { prisma } = await import("@/lib/server/prisma");
  const { default: Redis } = await import("ioredis");
  const redis = new Redis(process.env.REDIS_URL!);
  const api = await import("./route");
  const wallet = await import("../moons/route");
  const direct = await import("../../chats/[link]/route");
  const { getOrCreateSavedDialog } = await import("@/lib/server/chat");
  const { getChatListPayload } = await import("@/lib/server/chat-list");
  const suffix = randomUUID().replaceAll("-", "").slice(0, 7);
  const makeUser = (role: string, balance = 0) => {
    const link = "selfgift" + role + suffix;
    return prisma.user.create({ data: {
      id: "eclipsegiftfixture" + link, link, email: link + "@eclipse.invalid",
      displayName: role, passwordHash: "fixture", moonBalance: balance, verified: true,
    } });
  };
  const buyer = await makeUser("buyer", 100), foreign = await makeUser("foreign", 100);
  const request = (owner: string, path: string, method: "GET" | "POST" | "PATCH" = "GET", data?: object) =>
    new NextRequest("https://eclipse.test" + path, { method,
      headers: { "x-gift-fixture-user": owner, "Content-Type": "application/json" },
      body: data ? JSON.stringify(data) : undefined,
    });
  const path = "/api/settings/gifts";
  const order = { target: "saved", recipientId: buyer.id, kind: "bear", expectedPrice: 15, requestId: randomUUID(), hideSender: true, greeting: "Fixture private caption" };
  const post = (body: object, owner = buyer.id) => api.POST(request(owner, path, "POST", body));
  const balance = async (id: string) => (await (await wallet.GET(request(id, "/api/settings/moons"))).json()).data.balance;
  const collection = async (id: string, tail = "") => (await (await api.GET(request(id, path + tail))).json()).data.items;
  const saved = async (id: string, exact?: string) => {
    const res = await direct.GET(request(id, "/api/chats/saved?chatType=saved" + (exact ? "&messageId=" + encodeURIComponent(exact) : "")),
      { params: Promise.resolve({ link: "saved" }) });
    expect(res.status).toBe(200);
    return (await res.json()).data;
  };
  const events = async (id: string) => (await redis.xrange("realtime:v1:user:" + id, "-", "+"))
    .map(([, row]) => JSON.parse(row[row.indexOf("event") + 1]));
  const flush = async () => { await Promise.all(fake.after.splice(0).map(run => run())); };
  const failTrigger = 'eclipse_saved_gift_fixture_fail_receipt';
  try {
    expect((await post({ ...order, target: undefined })).status).toBe(400);
    expect((await post({ ...order, recipientId: foreign.id })).status).toBe(403);
    expect((await post(order, foreign.id)).status).toBe(403);
    expect((await post({ ...order, expectedPrice: 1 })).status).toBe(409);
    expect((await post({ ...order, kind: "frog", expectedPrice: 500 })).status).toBe(409);
    expect(await balance(buyer.id)).toBe(100);
    expect(await balance(foreign.id)).toBe(100);

    await prisma.$executeRawUnsafe(`CREATE FUNCTION eclipse_saved_gift_fixture_fail_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW."id" LIKE 'gift:%' THEN RAISE EXCEPTION 'fixture saved receipt write failed'; END IF; RETURN NEW; END $$`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER eclipse_saved_gift_fixture_fail_receipt BEFORE INSERT ON "Message"
      FOR EACH ROW EXECUTE FUNCTION eclipse_saved_gift_fixture_fail_receipt()`);
    expect((await post(order)).status).toBe(500);
    expect(await balance(buyer.id)).toBe(100);
    expect(await prisma.moonGift.count({ where: { senderId: buyer.id } })).toBe(0);
    expect(await prisma.moonOperation.count({ where: { userId: buyer.id, amount: { lt: 0 } } })).toBe(0);
    expect(await prisma.conversation.count({ where: { ownerUserId: buyer.id, type: "saved" } })).toBe(0);
    expect(fake.after).toHaveLength(0);
    await prisma.$executeRawUnsafe('DROP TRIGGER eclipse_saved_gift_fixture_fail_receipt ON "Message"');
    await prisma.$executeRawUnsafe("DROP FUNCTION eclipse_saved_gift_fixture_fail_receipt()");

    const conversationId = await getOrCreateSavedDialog(buyer.id);
    // Opaque, synthetically stored ciphertext: verifies the existing GET shape, without altering encryption.
    const note = { id: randomUUID(), cipherText: "TE5uYmNDRmFXb0No", iv: "YWJjZA==", encryptedKeyForSender: "eHl6YQ==" };
    await prisma.message.create({ data: { ...note, senderId: buyer.id, conversationId, createdAt: new Date("2026-01-02T00:00:00Z") } });
    const previewNote = { id: note.id, cipherText: note.cipherText, iv: note.iv, encryptedKey: note.encryptedKeyForSender };
    const priorHistory = (await saved(buyer.id)).messages;
    expect(priorHistory).toMatchObject([previewNote]);
    expect(priorHistory[0]).not.toHaveProperty("systemPayload");
    const priorPushCount = await redis.xlen("realtime:v1:push");

    await redis.set("privacy:settings:v2:" + buyer.id, JSON.stringify({ showNewGifts: false }));
    const both = await Promise.all([post(order), post(order)]);
    // Simulate an interrupted response: the first two requests returned, but their bodies
    // are not consumed by the client. A retry of the original request token reads the same debit.
    expect(both.map(response => response.status)).toEqual([200, 200]);
    const repeated = await post(order);
    expect(repeated.status).toBe(200);
    const a = (await repeated.json()).data;
    const b = (await both[0].json()).data;
    expect(a.id).toBe(b.id);
    expect(a.replay).toBe(true);
    expect(a.wallet).toEqual(b.wallet);
    expect(a.wallet).toMatchObject({ userId: buyer.id, balance: 85 });
    const gift = { id: a.id, kind: "bear", recipientId: buyer.id, price: 15, greeting: null, selfGift: true };
    const payload = { eventType: "gift", title: "Вы купили подарок себе", body: "", metadata: { gift } };
    expect(a.message).toMatchObject({ id: "gift:" + a.id, chatType: "saved", fromLink: "saved",
      senderId: buyer.id, conversationId, isSystemMessage: true, systemPayload: payload });
    expect(a.collectionGift).toMatchObject({ id: a.id, displayed: false, hideSender: true, greeting: order.greeting });
    expect(await balance(buyer.id)).toBe(85);
    expect(await prisma.moonGift.count({ where: { senderId: buyer.id, recipientId: buyer.id } })).toBe(1);
    expect(await prisma.moonOperation.count({ where: { userId: buyer.id, amount: -15 } })).toBe(1);
    expect(await prisma.conversation.count({ where: { ownerUserId: buyer.id, type: "saved" } })).toBe(1);
    expect(await prisma.message.count({ where: { conversationId, id: a.message.id } })).toBe(1);
    expect((await post({ ...order, target: "direct", recipientId: foreign.id })).status).toBe(409);

    await flush();
    const pushed = (await events(buyer.id)).filter(event => event.name === "message:new");
    expect(pushed).toHaveLength(1);
    expect(pushed[0].data).toMatchObject({ ...a.message, wallet: a.wallet, collectionGift: a.collectionGift });
    expect(await events(foreign.id)).toHaveLength(0);
    expect(await redis.xlen("realtime:v1:push")).toBe(priorPushCount);
    const history = (await saved(buyer.id)).messages;
    expect(history).toMatchObject([previewNote, { id: a.message.id, systemPayload: payload }]);
    expect(history[0]).not.toHaveProperty("systemPayload");
    expect((await saved(buyer.id, note.id)).messages).toMatchObject([previewNote]);
    expect((await saved(buyer.id, a.message.id)).messages).toMatchObject([{ id: a.message.id, systemPayload: payload }]);
    expect((await saved(foreign.id, a.message.id)).messages).toHaveLength(0);
    const sidebar = await getChatListPayload(buyer.id, 20, null);
    expect(sidebar.chats.find(row => row.chatType === "saved")).toMatchObject({ lastMessage: payload.title, systemPayload: payload });
    expect(await collection(buyer.id)).toMatchObject([{ id: a.id, displayed: false }]);
    expect(await collection(foreign.id, "?profileId=" + buyer.id)).toHaveLength(0);
    const statuses = "?statuses=" + a.id;
    expect((await (await api.GET(request(buyer.id, path + statuses))).json()).data).toMatchObject({
      [a.id]: { greeting: order.greeting, displayed: false },
    });
    expect((await (await api.GET(request(foreign.id, path + statuses))).json()).data).toEqual({});
    const publish = await api.PATCH(request(buyer.id, path, "PATCH", { giftId: a.id, displayed: true }));
    expect(publish.status).toBe(200);
    const visible = await collection(foreign.id, "?profileId=" + buyer.id);
    expect(visible).toHaveLength(1);
    expect(Object.keys(visible[0]).sort()).toEqual(["createdAt", "greeting", "id", "kind", "price"]);
    expect(visible[0].greeting).toBe(order.greeting);

    const credit = await api.PATCH(request(buyer.id, path, "PATCH", { giftId: a.id, exchange: true }));
    expect(credit.status).toBe(200);
    expect((await credit.json()).data.exchangedMoons).toBe(13);
    expect(await balance(buyer.id)).toBe(98);
    expect((await saved(buyer.id, a.message.id)).messages).toHaveLength(1);
    expect(await collection(buyer.id)).toHaveLength(0);
    await redis.del("privacy:settings:v2:" + buyer.id);
    const fresh = await post({ ...order, requestId: randomUUID(), greeting: null });
    expect(fresh.status).toBe(200);
    const newId = (await fresh.json()).data.id;
    expect(await collection(foreign.id, "?profileId=" + buyer.id)).toMatchObject([{ id: newId }]);
    await api.PATCH(request(buyer.id, path, "PATCH", { giftId: newId, displayed: false }));
    expect(await collection(foreign.id, "?profileId=" + buyer.id)).toHaveLength(0);
    await flush();
  } finally {
    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS ' + failTrigger + ' ON "Message"');
    await prisma.$executeRawUnsafe("DROP FUNCTION IF EXISTS eclipse_saved_gift_fixture_fail_receipt()");
    await redis.del("privacy:settings:v2:" + buyer.id);
    const ids = [buyer.id, foreign.id];
    await prisma.conversation.deleteMany({ where: { participants: { some: { userId: { in: ids } }, every: { userId: { in: ids } } } } });
    await prisma.user.deleteMany({ where: { id: { in: ids }, email: { endsWith: "@eclipse.invalid" } } });
    redis.disconnect();
    await prisma.$disconnect();
  }
}, 30_000);

it.skipIf(!enabled)("reserves the last serial once across wallets, with independent editions and safe retries", async () => {
  const { prisma } = await import("@/lib/server/prisma");
  const { sendMoonGift, listMoonGifts, exchangeMoonGift } = await import("@/lib/server/moon-gifts");
  const kinds = ["spark-midnight", "spark-crimson"];
  const users = await Promise.all([0, 1].map(i => {
    const link = "spark" + randomUUID().replaceAll("-", "").slice(0, 10);
    return prisma.user.create({ data: {
      id: "eclipsegiftfixture" + link, link, email: link + "@eclipse.invalid",
      displayName: "Buyer " + i, passwordHash: "fixture", moonBalance: 15000, verified: true,
    } });
  }));
  const orders = users.map(user => ({
    target: "saved" as const, recipientId: user.id, kind: kinds[0], expectedPrice: 5000,
    requestId: randomUUID(), hideSender: true, greeting: null,
  }));
  try {
    await prisma.moonGiftIssue.create({ data: { kind: kinds[0], issued: 2499 } });
    const results = await Promise.allSettled(users.map((user, i) => sendMoonGift(user, orders[i])));
    const winner = results.findIndex(r => r.status === "fulfilled");
    expect(winner).toBeGreaterThanOrEqual(0);
    expect(results[1 - winner]).toMatchObject({ status: "rejected", reason: { message: "Распродан" } });
    const user = users[winner];
    const retry = await sendMoonGift(user, orders[winner]);
    expect(retry.result).toMatchObject({ replay: true, balance: 10000, message: { systemPayload: { metadata: { gift: { serialNumber: 2500 } } } } });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: users[1 - winner].id } })).moonBalance).toBe(15000);
    await exchangeMoonGift(user.id, retry.result.id);
    expect((await prisma.moonGiftIssue.findUniqueOrThrow({ where: { kind: kinds[0] } })).issued).toBe(2500);
    const peer = users[1 - winner];
    await sendMoonGift(user, { ...orders[winner], target: "direct", recipientId: peer.id, kind: kinds[1], requestId: randomUUID() });
    expect((await listMoonGifts(peer.id, { limit: 5 })).items[0]).toMatchObject({ serialNumber: 1 });
    expect((await listMoonGifts(user.id, { profileId: peer.id, limit: 5 })).items[0]).toMatchObject({ serialNumber: 1 });
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: users.map(u => u.id) } } });
    await prisma.moonGiftIssue.deleteMany({ where: { kind: { in: kinds } } });
  }
}, 30000);
