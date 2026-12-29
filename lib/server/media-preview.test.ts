import { expect, it, vi } from "vitest";
import sharp from "sharp";
const mocks = vi.hoisted(() => ({ stream: vi.fn() }));
vi.mock("./media-storage", () => ({ getMediaObjectStream: mocks.stream }));
import { getSmallMediaPreview } from "./media-preview";
it("shares concurrent work and produces a small actual image", async () => {
  const image = await sharp({ create: { width: 640, height: 320, channels: 3, background: "#e33974" } }).png().toBuffer();
  mocks.stream.mockResolvedValue({ contentType: "image/png", contentLength: image.length, body: new ReadableStream({ start(controller) { controller.enqueue(image); controller.close(); } }) });
  const [a, b] = await Promise.all([getSmallMediaPreview("test", "same-image"), getSmallMediaPreview("test", "same-image")]);
  expect(mocks.stream).toHaveBeenCalledOnce();
  expect(a).toBe(b);
  const metadata = await sharp(a).metadata();
  expect(metadata).toMatchObject({ width: 32, height: 16, format: "webp" });
  expect(a.length).toBeLessThan(1024);
});
