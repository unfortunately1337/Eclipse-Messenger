import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ access: vi.fn(), preview: vi.fn() }));
vi.mock("@/lib/server/media-access", () => ({ requireMediaAccess: mocks.access }));
vi.mock("@/lib/server/media-preview", () => ({ getSmallMediaPreview: mocks.preview }));
import { GET } from "./route";
const req = (url: string) => new NextRequest(`http://localhost/api/media/preview?url=${encodeURIComponent(url)}`);
beforeEach(() => {
  vi.resetAllMocks();
  mocks.access.mockResolvedValue({ kind: "image", bucket: "test", objectKey: "image.jpg", clientEncrypted: false });
  mocks.preview.mockResolvedValue(Buffer.from("preview"));
});
it("checks access before consulting the thumbnail cache", async () => {
  mocks.access.mockRejectedValue(new Error("No access"));
  expect((await GET(req("/media/private.jpg"))).status).toBe(404);
  expect(mocks.preview).not.toHaveBeenCalled();
});
it.each(["https://example.com/image.jpg", "/media/../private", "/uploads/../private", "/media/a\\b"])("does not fetch an arbitrary or invalid source %s", async url => {
  expect((await GET(req(url))).status).toBe(404);
  expect(mocks.access).not.toHaveBeenCalled();
});
it("serves an authorized image preview with private cache policy", async () => {
  const response = await GET(req("/media/image.jpg"));
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/webp");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.text()).toBe("preview");
});
it.each([{ kind: "video" }, { kind: "image", clientEncrypted: true }])("does not decode unsupported media %j", async fields => {
  mocks.access.mockResolvedValue({ bucket: "test", objectKey: "file", ...fields });
  expect((await GET(req("/media/file"))).status).toBe(404);
  expect(mocks.preview).not.toHaveBeenCalled();
});
