import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { createE2EIdentity, setActiveE2EUserId } from "./e2e";
import { confirmPeerKey, directSafetyCode, exportPeerTrust, importPeerTrust, observePeerKey, publicKeyFingerprint, readPeerTrust, requireTrustedPeerKey, requirePinnedDirectTransport } from "./peer-key-trust";
import { trustedSharedKeyRecipients } from "./trusted-recipients";

let own: string, peer: string, attacker: string;
beforeAll(async () => { [own, peer, attacker] = await Promise.all([0, 1, 2].map(async () => (await createE2EIdentity()).publicKeyBase64)); });
beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), clear: () => values.clear() });
  setActiveE2EUserId("alice");
});
afterEach(() => { setActiveE2EUserId(null); vi.unstubAllGlobals(); });

async function verify(publicKey = peer, baseline: string | null = null) {
  await confirmPeerKey({ ownerId: "alice", peerId: "bob", publicKey, expectedTrustedFingerprint: baseline,
    verification: { ownPublicKey: own, comparedCode: await directSafetyCode("alice", own, "bob", publicKey) }, link: "bob" });
}
describe("durable peer-key trust", () => {
  it("pins first contact as TOFU, never implicitly verified", async () => {
    await requireTrustedPeerKey("alice", "bob", peer, "bob");
    const record = await readPeerTrust("alice", "bob");
    expect(record).toMatchObject({ fingerprint: (await publicKeyFingerprint(peer)).fingerprint, verifiedAt: null, pending: null });
    await expect(requireTrustedPeerKey("alice", "bob", peer, "bob")).resolves.toBe(peer);
  });
  it("blocks replacement and keeps the trusted key and verification decision intact", async () => {
    await verify();
    const original = await readPeerTrust("alice", "bob");
    await expect(requireTrustedPeerKey("alice", "bob", attacker, "bob")).rejects.toMatchObject({ code: "changed" });
    const changed = await readPeerTrust("alice", "bob");
    expect(changed?.fingerprint).toBe(original?.fingerprint);
    expect(changed?.verifiedAt).toBe(original?.verifiedAt);
    expect(changed?.pending?.publicKey).toBe(attacker);
    // Replaying the old key does not silently dismiss a detected substitution.
    await expect(requireTrustedPeerKey("alice", "bob", peer)).rejects.toMatchObject({ code: "changed" });
  });
  it("requires a matching independently compared code for the verified state", async () => {
    const first = await observePeerKey("alice", "bob", peer);
    await expect(confirmPeerKey({ ownerId: "alice", peerId: "bob", publicKey: peer, expectedTrustedFingerprint: first.fingerprint, verification: { ownPublicKey: own, comparedCode: "wrong" } })).rejects.toThrow("не совпадает");
    expect((await readPeerTrust("alice", "bob"))?.verifiedAt).toBeNull();
    await verify(peer, first.fingerprint);
    expect((await readPeerTrust("alice", "bob"))?.verifiedAt).toEqual(expect.any(Number));
    expect(await directSafetyCode("alice", own, "bob", peer)).toBe(await directSafetyCode("bob", peer, "alice", own));
  });
  it("explicitly accepts a replacement as unverified and rejects stale confirmations", async () => {
    await verify();
    const first = (await readPeerTrust("alice", "bob"))!;
    await observePeerKey("alice", "bob", attacker);
    await confirmPeerKey({ ownerId: "alice", peerId: "bob", publicKey: attacker, expectedTrustedFingerprint: first.fingerprint });
    expect(await readPeerTrust("alice", "bob")).toMatchObject({ publicKey: attacker, verifiedAt: null, pending: null });
    await expect(confirmPeerKey({ ownerId: "alice", peerId: "bob", publicKey: peer, expectedTrustedFingerprint: first.fingerprint })).rejects.toMatchObject({ code: "changed" });
  });
  it("uses an explicitly accepted new pin for stale tab snapshots without creating a false substitution", async () => {
    const first = await observePeerKey("alice", "bob", peer, "bob");
    await observePeerKey("alice", "bob", attacker, "bob");
    await confirmPeerKey({ ownerId: "alice", peerId: "bob", publicKey: attacker, expectedTrustedFingerprint: first.fingerprint });
    await expect(requireTrustedPeerKey("alice", "bob", peer, "bob", first.fingerprint)).resolves.toBe(attacker);
    expect((await readPeerTrust("alice", "bob"))?.pending).toBeNull();
    // An actual new response still gets observed and blocked, even if the tab is stale.
    await observePeerKey("alice", "bob", peer, "bob");
    await expect(requireTrustedPeerKey("alice", "bob", peer, "bob", first.fingerprint)).rejects.toMatchObject({ code: "changed" });
  });
  it("can reject a substitution by independently reverifying the original key without dismissing an unseen later candidate", async () => {
    await verify(); const first = (await readPeerTrust("alice", "bob"))!;
    await observePeerKey("alice", "bob", attacker);
    const code = await directSafetyCode("alice", own, "bob", peer);
    await expect(confirmPeerKey({ ownerId: "alice", peerId: "bob", publicKey: peer, expectedTrustedFingerprint: first.fingerprint,
      expectedPendingFingerprint: "not-the-displayed-candidate", verification: { ownPublicKey: own, comparedCode: code } })).rejects.toMatchObject({ code: "changed" });
    const pending = (await readPeerTrust("alice", "bob"))!.pending!;
    await confirmPeerKey({ ownerId: "alice", peerId: "bob", publicKey: peer, expectedTrustedFingerprint: first.fingerprint,
      expectedPendingFingerprint: pending.fingerprint, verification: { ownPublicKey: own, comparedCode: code } });
    await expect(requireTrustedPeerKey("alice", "bob", peer)).resolves.toBe(peer);
    expect((await readPeerTrust("alice", "bob"))?.verifiedAt).not.toBeNull();
  });
  it("serializes conflicting first-contact decisions from simultaneous tabs", async () => {
    const attempts = await Promise.allSettled([requireTrustedPeerKey("alice", "bob", peer), requireTrustedPeerKey("alice", "bob", attacker)]);
    expect(attempts.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(attempts.filter(result => result.status === "rejected")).toHaveLength(1);
    const stored = await readPeerTrust("alice", "bob");
    expect(stored?.pending).not.toBeNull();
    expect(stored?.fingerprint).not.toBe(stored?.pending?.fingerprint);
  });
  it("does not allow a server to evade a pin by changing the user ID at the same handle", async () => {
    await requireTrustedPeerKey("alice", "bob", peer, "@Bob");
    await expect(requireTrustedPeerKey("alice", "fake-bob", attacker, "bob")).rejects.toMatchObject({ code: "identity" });
    expect(await readPeerTrust("alice", "fake-bob")).toBeNull();
  });
  it("preserves IndexedDB pins after localStorage is cleared", async () => {
    await verify(); localStorage.clear();
    await expect(requireTrustedPeerKey("alice", "bob", attacker)).rejects.toMatchObject({ code: "changed" });
    expect((await readPeerTrust("alice", "bob"))?.verifiedAt).not.toBeNull();
  });
  it("fails closed after IndexedDB loss and can recover by comparing the code again", async () => {
    await verify(); vi.stubGlobal("indexedDB", new IDBFactory());
    await expect(requireTrustedPeerKey("alice", "bob", attacker)).rejects.toMatchObject({ code: "recovery" });
    await expect(confirmPeerKey({ ownerId: "alice", peerId: "bob", publicKey: attacker, expectedTrustedFingerprint: null })).rejects.toMatchObject({ code: "recovery" });
    await verify();
    await expect(requireTrustedPeerKey("alice", "bob", peer)).resolves.toBe(peer);
    // Other missing peers still need recovery; checking one must not reset the account.
    await expect(requireTrustedPeerKey("alice", "charlie", attacker)).rejects.toMatchObject({ code: "recovery" });
  });
  it("restores verified pins through an authenticated transfer and rejects corrupted or conflicting snapshots", async () => {
    await verify(); const snapshot = await exportPeerTrust("alice");
    vi.stubGlobal("indexedDB", new IDBFactory());
    const corrupt = structuredClone(snapshot); corrupt.peers[0].fingerprint = "0".repeat(64);
    await expect(importPeerTrust("alice", corrupt)).rejects.toThrow("отпечаток");
    await importPeerTrust("alice", snapshot);
    expect((await readPeerTrust("alice", "bob"))?.verifiedAt).toBe(snapshot.peers[0].verifiedAt);
    await expect(requireTrustedPeerKey("alice", "bob", attacker)).rejects.toMatchObject({ code: "changed" });
    await expect(importPeerTrust("alice", snapshot)).rejects.toMatchObject({ code: "changed" });
  });
  it("does not export a recovered subset as a complete clean trust directory", async () => {
    await verify(); vi.stubGlobal("indexedDB", new IDBFactory()); await verify();
    expect((await exportPeerTrust("alice")).recoveryRequired).toBe(true);
  });
  it("separates accounts and discards work continuing after an account switch", async () => {
    await verify(); const pending = observePeerKey("alice", "charlie", peer);
    setActiveE2EUserId("other"); await expect(pending).rejects.toMatchObject({ code: "scope" });
    await requireTrustedPeerKey("other", "bob", attacker);
    expect((await readPeerTrust("other", "bob"))?.verifiedAt).toBeNull();
    await expect(readPeerTrust("alice", "bob")).rejects.toMatchObject({ code: "scope" });
    setActiveE2EUserId("alice"); expect((await readPeerTrust("alice", "bob"))?.publicKey).toBe(peer);
  });
  it("never falls back to a memory-only decision if durable storage is unavailable", async () => {
    await verify(); vi.stubGlobal("indexedDB", undefined);
    await expect(requireTrustedPeerKey("alice", "bob", peer)).rejects.toMatchObject({ code: "storage" });
  });
  it("cannot bypass a pinned human identity by advertising a bot or group transport", async () => {
    await requireTrustedPeerKey("alice", "bob", peer, "bob");
    await expect(requirePinnedDirectTransport("alice", "bob", "direct", true, "bob")).rejects.toMatchObject({ code: "identity" });
    await expect(requirePinnedDirectTransport("alice", "bob", "group", false, "fake-id")).rejects.toMatchObject({ code: "identity" });
    await expect(requirePinnedDirectTransport("alice", "bob", "direct", false, "bob")).resolves.toBeUndefined();
    await expect(requirePinnedDirectTransport("alice", "known-bot", "direct", true, "bot-id")).resolves.toBeUndefined();
  });
});
describe("group and channel public key directory", () => {
  it("uses the same peer pin as direct chats before wrapping group or history keys", async () => {
    await verify();
    await expect(trustedSharedKeyRecipients("alice", own, [{ userId: "alice", publicKey: own }, { userId: "bob", publicKey: attacker }])).rejects.toMatchObject({ code: "changed" });
    await expect(trustedSharedKeyRecipients("alice", own, [{ userId: "alice", publicKey: attacker }])).rejects.toMatchObject({ code: "identity" });
  });
  it("pins a previously unseen member without marking them verified", async () => {
    await trustedSharedKeyRecipients("alice", own, [{ userId: "bob", publicKey: peer }]);
    expect((await readPeerTrust("alice", "bob"))?.verifiedAt).toBeNull();
    await expect(requireTrustedPeerKey("alice", "bob", attacker, "bob")).rejects.toMatchObject({ code: "changed" });
  });
});
