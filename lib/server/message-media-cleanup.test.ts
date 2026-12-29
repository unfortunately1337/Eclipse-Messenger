import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ assets: vi.fn(), erase: vi.fn(), remove: vi.fn(), reschedule: vi.fn() }));
vi.mock("./prisma", () => ({ prisma: { mediaAsset: {
  findMany: mocks.assets, deleteMany: mocks.remove, updateMany: mocks.reschedule,
} } }));
vi.mock("./media-storage", () => ({ deleteMediaObject: mocks.erase }));
import { cleanupDeletedMessageMedia } from "./message-media-cleanup";

const upload = { id: "image", bucket: "test", objectKey: "media/photo" };
beforeEach(() => { vi.resetAllMocks(); mocks.assets.mockResolvedValue([{ ...upload }]); });
afterEach(() => { vi.restoreAllMocks(); });
it("erases the object before its retry record and joins concurrent workers", async () => {
  await Promise.all([cleanupDeletedMessageMedia(), cleanupDeletedMessageMedia()]);
  expect(mocks.assets).toHaveBeenCalledOnce();
  expect(mocks.assets.mock.calls[0][0].where).toMatchObject({
    status: "deleting", clientEncrypted: true, accessGrants: { none: {} },
  });
  expect(mocks.erase).toHaveBeenCalledWith("test", "media/photo", { strict: true });
  expect(mocks.erase.mock.invocationCallOrder[0]).toBeLessThan(mocks.remove.mock.invocationCallOrder[0]);
  expect(mocks.remove).toHaveBeenCalledWith({ where: { id: upload.id, status: "deleting", clientEncrypted: true } });
});
it("keeps unavailable objects inaccessible and retries them without blocking other files", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mocks.assets.mockResolvedValueOnce([upload, { ...upload, id:"second", objectKey:"media/second" }]);
  mocks.erase.mockRejectedValueOnce(new Error("storage offline"));
  await cleanupDeletedMessageMedia();
  expect(mocks.erase).toHaveBeenCalledTimes(2);
  expect(mocks.reschedule).toHaveBeenCalledOnce();
  expect(mocks.remove).toHaveBeenCalledOnce();
  expect(mocks.remove.mock.calls[0][0].where.id).toBe("image");
  expect(mocks.reschedule.mock.calls[0][0].where.id).toBe("second");
});
