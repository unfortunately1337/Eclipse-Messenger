import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { constants, createHash, generateKeyPairSync, sign } from "node:crypto";

type Row = { userId: string; rsaFingerprint: string; signingFingerprint: string; rsaPublicKey: string; signingPublicKey: string; signature: string };
const state = vi.hoisted(() => ({ rows: new Map<string, Row>(), cache: new Map<string, string>(), failWrite: false, failCache: false }));
vi.mock("./prisma", () => ({ prisma: { e2EESigningCertificate: {
  findUnique: async ({ where }: { where: { userId_rsaFingerprint_signingFingerprint: Pick<Row, "userId" | "rsaFingerprint" | "signingFingerprint"> } }) => state.rows.get(JSON.stringify(where.userId_rsaFingerprint_signingFingerprint)) ?? null,
  upsert: async ({ where, create }: { where: { userId_rsaFingerprint_signingFingerprint: Pick<Row, "userId" | "rsaFingerprint" | "signingFingerprint"> }; create: Row }) => {
    if (state.failWrite) throw Error("database unavailable");
    const key = JSON.stringify(where.userId_rsaFingerprint_signingFingerprint);
    if (!state.rows.has(key)) state.rows.set(key, create);
  },
} } }));
vi.mock("./redis", () => ({ redis: { get: async (key: string) => {
  if (state.failCache) throw Error("cache unavailable");
  return state.cache.get(key) ?? null;
} } }));
import { legacySigningCertificateKey, readSigningCertificate, saveSigningCertificate } from "./e2ee-signing-certificates";
let certificate: { subjectId: string; rsaPublicKey: string; signingPublicKey: string; signature: string };
const hash = (value: string) => createHash("sha256").update(Buffer.from(value, "base64")).digest("hex");
beforeAll(() => {
  const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const fields = { subjectId: "alice", rsaPublicKey: pair.publicKey.export({ format: "der", type: "spki" }).toString("base64"), signingPublicKey: Buffer.alloc(32, 7).toString("base64") };
  const data = Buffer.from(JSON.stringify(["eclipse:account-signing-certificate:v3", fields.subjectId, fields.rsaPublicKey, fields.signingPublicKey]));
  certificate = { ...fields, signature: sign("sha256", data, { key: pair.privateKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }).toString("base64") };
});
beforeEach(() => { state.rows.clear(); state.cache.clear(); state.failWrite = false; state.failCache = false; });
const read = () => readSigningCertificate("alice", hash(certificate.rsaPublicKey), hash(certificate.signingPublicKey));
it("keeps certificates available after Redis is cleared or unavailable", async () => {
  await saveSigningCertificate("alice", certificate);
  state.cache.clear(); state.failCache = true;
  expect(await read()).toEqual(certificate);
});
it("migrates a valid legacy certificate and then reads it without Redis", async () => {
  state.cache.set(legacySigningCertificateKey("alice", hash(certificate.rsaPublicKey), hash(certificate.signingPublicKey)), JSON.stringify(certificate));
  expect(await read()).toEqual(certificate);
  expect(state.rows.size).toBe(1);
  state.cache.clear(); state.failCache = true;
  expect(await read()).toEqual(certificate);
});
it("does not promote forged certificates or mismatched cache identities", async () => {
  const key = legacySigningCertificateKey("alice", hash(certificate.rsaPublicKey), hash(certificate.signingPublicKey));
  for (const changed of [{ ...certificate, subjectId: "mallory" }, { ...certificate, signature: Buffer.alloc(256).toString("base64") }, { ...certificate, signingPublicKey: Buffer.alloc(32, 9).toString("base64") }]) {
    state.cache.set(key, JSON.stringify(changed));
    expect(await read()).toBeNull();
    expect(state.rows.size).toBe(0);
  }
  state.cache.set(legacySigningCertificateKey("alice", hash(certificate.rsaPublicKey), "a".repeat(64)), JSON.stringify(certificate));
  expect(await readSigningCertificate("alice", hash(certificate.rsaPublicKey), "a".repeat(64))).toBeNull();
});
it("rejects cross-account uploads and never acknowledges a failed durable write", async () => {
  await expect(saveSigningCertificate("bob", certificate)).rejects.toMatchObject({ status: 403 });
  expect(state.rows.size).toBe(0);
  state.failWrite = true;
  await expect(saveSigningCertificate("alice", certificate)).rejects.toThrow("database unavailable");
});
