import { prisma } from "./prisma";
import { deleteMediaObject } from "./media-storage";

// status='deleting' immediately denies reads and new links. The row itself
// serves as a durable retry record until both local storage and S3 succeed.
let running: Promise<void> | null = null;
export function cleanupDeletedMessageMedia(): Promise<void> {
  if (!running) running = drain().finally(() => { running = null; });
  return running;
}

async function drain() {
  const assets = await prisma.mediaAsset.findMany({
    where: {
      status: "deleting", clientEncrypted: true, expiresAt: { lte: new Date() },
      scopeType: { in: ["conversation", "saved", "group", "channel"] }, accessGrants: { none: {} },
    },
    select: { id: true, bucket: true, objectKey: true },
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }], take: 100,
  });
  const consume = async () => {
    for (let asset = assets.pop(); asset; asset = assets.pop()) {
      const where = { id: asset.id, status: "deleting", clientEncrypted: true };
      try {
        if (asset.bucket && asset.objectKey) await deleteMediaObject(asset.bucket, asset.objectKey, { strict: true });
        await prisma.mediaAsset.deleteMany({ where });
      } catch {
        await prisma.mediaAsset.updateMany({ where, data: { expiresAt: new Date(Date.now() + 60_000) } });
        console.warn("Attachment removal will be retried");
      }
    }
  };
  if (assets.length) await Promise.all([consume(), consume()]);
}
