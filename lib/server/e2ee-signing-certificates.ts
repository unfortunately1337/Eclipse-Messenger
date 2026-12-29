import { constants, createHash, createPublicKey, verify } from "node:crypto";
import { z } from "zod";
import { prisma } from "./prisma";
import { redis } from "./redis";
import { HttpError } from "./http";

export const signingCertificateSchema = z.object({
  subjectId: z.string().min(1).max(128),
  rsaPublicKey: z.string().min(344).max(2048),
  signingPublicKey: z.string().length(44),
  signature: z.string().min(344).max(1368),
}).strict();
type Certificate = z.infer<typeof signingCertificateSchema>;
const hash = (value: string) => createHash("sha256").update(Buffer.from(value, "base64")).digest("hex");
export const legacySigningCertificateKey = (userId: string, rsa: string, signing: string) =>
  `e2ee:v3:certificate:${encodeURIComponent(userId)}:${rsa}:${signing}`;

export function validateSigningCertificate(raw: unknown) {
  const certificate = signingCertificateSchema.parse(raw);
  for (const value of [certificate.rsaPublicKey, certificate.signingPublicKey, certificate.signature]) {
    if (Buffer.from(value, "base64").toString("base64") !== value) throw new HttpError(400, "Invalid certificate encoding");
  }
  if (Buffer.from(certificate.signingPublicKey, "base64").length !== 32) throw new HttpError(400, "Invalid signing key");
  const publicKey = createPublicKey({ key: Buffer.from(certificate.rsaPublicKey, "base64"), format: "der", type: "spki" });
  const bits = publicKey.asymmetricKeyDetails?.modulusLength;
  if (publicKey.asymmetricKeyType !== "rsa" || !bits || bits < 2048 || bits > 8192) throw new HttpError(400, "Invalid RSA key");
  const data = Buffer.from(JSON.stringify(["eclipse:account-signing-certificate:v3", certificate.subjectId, certificate.rsaPublicKey, certificate.signingPublicKey]));
  if (!verify("sha256", data, { key: publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }, Buffer.from(certificate.signature, "base64"))) {
    throw new HttpError(403, "Invalid certificate signature");
  }
  return certificate;
}

async function persist(certificate: Certificate) {
  const identity = { userId: certificate.subjectId, rsaFingerprint: hash(certificate.rsaPublicKey), signingFingerprint: hash(certificate.signingPublicKey) };
  await prisma.e2EESigningCertificate.upsert({
    where: { userId_rsaFingerprint_signingFingerprint: identity },
    create: { ...identity, rsaPublicKey: certificate.rsaPublicKey, signingPublicKey: certificate.signingPublicKey, signature: certificate.signature },
    update: {},
  });
}

export async function saveSigningCertificate(ownerId: string, raw: unknown) {
  const certificate = validateSigningCertificate(raw);
  if (certificate.subjectId !== ownerId) throw new HttpError(403, "Certificate owner mismatch");
  // A successful response means the certificate survives cache eviction/restart.
  await persist(certificate);
}

export async function readSigningCertificate(userId: string, rsa: string, signing: string): Promise<Certificate | null> {
  const row = await prisma.e2EESigningCertificate.findUnique({
    where: { userId_rsaFingerprint_signingFingerprint: { userId, rsaFingerprint: rsa, signingFingerprint: signing } },
  });
  if (row) return { subjectId: row.userId, rsaPublicKey: row.rsaPublicKey, signingPublicKey: row.signingPublicKey, signature: row.signature };
  const raw = await redis.get(legacySigningCertificateKey(userId, rsa, signing));
  if (!raw) return null;
  // Redis is only a migration source. Never promote an unverified cache value.
  let certificate: Certificate;
  try { certificate = validateSigningCertificate(JSON.parse(raw)); } catch { return null; }
  if (certificate.subjectId !== userId || hash(certificate.rsaPublicKey) !== rsa || hash(certificate.signingPublicKey) !== signing) return null;
  await persist(certificate);
  return certificate;
}
