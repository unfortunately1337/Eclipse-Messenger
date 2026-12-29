import { afterEach, describe, expect, it } from "vitest";
import { cacheMediaBlobUrl, cacheMediaPreviewDetails, clearMediaBlobCache, getCachedMediaUrl, getDecodedMediaPreview, getLocalMediaAspectRatio, hasCachedMediaUrl } from "./media-cache";

afterEach(clearMediaBlobCache);

describe("attachment preview dimensions", () => {
  it("enriches an existing poster with the decoded portrait dimensions", () => {
    cacheMediaPreviewDetails("/old-photo", { preview: "poster" });
    cacheMediaPreviewDetails("/old-photo", { aspectRatio: 9 / 16 });
    expect(getDecodedMediaPreview("/old-photo")).toBe("poster");
    expect(getLocalMediaAspectRatio("/old-photo")).toBe(9 / 16);
  });

  it("retains dimensions while a video frame is added later", () => {
    cacheMediaPreviewDetails("/video", { aspectRatio: 16 / 9 });
    cacheMediaPreviewDetails("/video", { preview: "first frame" });
    cacheMediaPreviewDetails("/video", { aspectRatio: Number.NaN });
    expect(getLocalMediaAspectRatio("/video")).toBe(16 / 9);
    expect(getDecodedMediaPreview("/video")).toBe("first frame");
  });

  it("replaces stale dimensions when the actual image has been decoded", () => {
    cacheMediaPreviewDetails("/photo", { aspectRatio: 4 / 3 });
    cacheMediaPreviewDetails("/photo", { aspectRatio: 0.54 });
    expect(getLocalMediaAspectRatio("/photo")).toBe(0.54);
  });
});

describe("retained media limits", () => {
  it("keeps recently viewed files when the entry limit is reached", () => {
    for (let i = 0; i < 256; i++) cacheMediaBlobUrl(`/image-${i}`, `blob:qa-${i}`, 1);
    getCachedMediaUrl("/image-0");
    cacheMediaBlobUrl("/image-256", "blob:qa-256", 1);
    expect(hasCachedMediaUrl("/image-0")).toBe(true);
    expect(hasCachedMediaUrl("/image-1")).toBe(false);
    expect(hasCachedMediaUrl("/image-256")).toBe(true);
  });
  it("bounds retained bytes rather than clearing every viewed file", () => {
    const size = 64 * 1024 * 1024;
    cacheMediaBlobUrl("/a", "blob:qa-a", size);
    cacheMediaBlobUrl("/b", "blob:qa-b", size);
    getCachedMediaUrl("/a");
    cacheMediaBlobUrl("/c", "blob:qa-c", size);
    expect(hasCachedMediaUrl("/a")).toBe(true);
    expect(hasCachedMediaUrl("/b")).toBe(false);
    expect(hasCachedMediaUrl("/c")).toBe(true);
  });
});
