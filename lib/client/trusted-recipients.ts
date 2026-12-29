"use client";
import { publicKeyFingerprint, requireTrustedPeerKey, KeyTrustError } from "./peer-key-trust";

/** Authorize the complete directory response before wrapping any current or historical group key. */
export async function trustedSharedKeyRecipients(ownerId: string, ownPublicKey: string, members: Array<{ userId: string; publicKey: string | null }>) {
  if (!ownerId) throw new Error("Не определён владелец ключей");
  const own = await publicKeyFingerprint(ownPublicKey);
  const ids = new Set<string>();
  return Promise.all(members.map(async member => {
    if (!member.userId || ids.has(member.userId)) throw new Error("Некорректный список получателей ключа");
    ids.add(member.userId);
    if (!member.publicKey) return member;
    if (member.userId === ownerId) {
      if ((await publicKeyFingerprint(member.publicKey)).fingerprint !== own.fingerprint) throw new KeyTrustError("identity", "Сервер вернул другой ключ вашего аккаунта");
      return { userId: ownerId, publicKey: own.publicKey };
    }
    return { userId: member.userId, publicKey: await requireTrustedPeerKey(ownerId, member.userId, member.publicKey) };
  }));
}
