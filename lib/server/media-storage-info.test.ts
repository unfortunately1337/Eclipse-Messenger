import fs from "node:fs";
import { HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getMediaObjectInfo } from "./media-storage";

beforeEach(() => {
  vi.stubEnv("S3_ENDPOINT", "http://fixture.invalid"); vi.stubEnv("S3_ACCESS_KEY", "fixture"); vi.stubEnv("S3_SECRET_KEY", "fixture");
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

it("reads a local video's stat and metadata, never its encrypted body", async () => {
  vi.spyOn(fs.promises, "stat").mockResolvedValue({ isFile: () => true, size: 90_000_000, mtimeMs: 1000 } as never);
  const read = vi.spyOn(fs.promises, "readFile").mockImplementation(async path => {
    expect(String(path)).toMatch(/\.json$/);
    return JSON.stringify({ mimeType: "video/mp4", metadata: { "eclipse-encryption": "aes-256-gcm-v1", "eclipse-iv": Buffer.alloc(12).toString("base64"), "eclipse-tag": Buffer.alloc(16).toString("base64") } });
  });
  const s3 = vi.spyOn(S3Client.prototype, "send");
  expect(await getMediaObjectInfo("test", "media/video/test.bin")).toMatchObject({ contentType: "video/mp4", contentLength: 90_000_000, acceptRanges: "bytes" });
  expect(read).toHaveBeenCalledOnce(); expect(s3).not.toHaveBeenCalled();
});

it("uses S3 HEAD and preserves object fallback without a GET", async () => {
  vi.spyOn(fs.promises, "stat").mockRejectedValue(Object.assign(Error("missing"), { code: "ENOENT" }));
  const send = vi.spyOn(S3Client.prototype, "send").mockImplementation(async command => {
    expect(command).toBeInstanceOf(HeadObjectCommand);
    if ((command as HeadObjectCommand).input.Key === "old.mp4") throw Object.assign(Error("missing"), { name: "NotFound" });
    return { ContentType: "video/mp4", ContentLength: 25_000_000, ETag: '"storage-etag"' };
  });
  expect(await getMediaObjectInfo("test", "old.mp4")).toMatchObject({ contentType: "video/mp4", contentLength: 25_000_000, etag: '"storage-etag"' });
  expect(send).toHaveBeenCalledTimes(2);
});

it("rejects malformed encryption metadata instead of reporting a usable object", async () => {
  vi.spyOn(fs.promises, "stat").mockRejectedValue(Error("missing"));
  vi.spyOn(S3Client.prototype, "send").mockResolvedValue({ ContentLength: 12, Metadata: { "eclipse-encryption": "aes-256-gcm-v1", "eclipse-iv": "AA==" } } as never);
  await expect(getMediaObjectInfo("test", "bad.bin")).rejects.toThrow("IV is invalid");
});
