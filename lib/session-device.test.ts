import { describe, expect, it } from "vitest";
import { parseSessionDevice } from "./session-device";

const appleMobile = (platform: string, browser: string) =>
  `Mozilla/5.0 (${platform}) AppleWebKit/605.1.15 (KHTML, like Gecko) ${browser} Mobile/15E148 Safari/604.1`;

describe("recorded device labels", () => {
  it.each(["18_6", "18_6_2", "18_7", "18_7_1"])("does not present Safari compatibility token %s as the actual OS", version => {
    expect(parseSessionDevice(appleMobile(`iPhone; CPU iPhone OS ${version} like Mac OS X`, "Version/26.1"))).toMatchObject({
      kind: "iphone", osFamily: "iOS", osVersion: null, browser: "Apple Safari", browserVersion: "26.1",
    });
  });

  it("keeps explicitly reported, older mobile Safari OS versions", () => {
    expect(parseSessionDevice(appleMobile("iPhone; CPU iPhone OS 18_7 like Mac OS X", "Version/18.7"))).toMatchObject({
      kind: "iphone", osFamily: "iOS", osVersion: "18.7",
    });
  });

  it("describes iPad with available evidence and does not infer a Mac from desktop Safari mode", () => {
    expect(parseSessionDevice(appleMobile("iPad; CPU OS 18_7 like Mac OS X", "Version/26.1"))).toMatchObject({
      kind: "ipad", osFamily: "iPadOS", osVersion: null, browser: "Apple Safari",
    });
    expect(parseSessionDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.1 Safari/605.1.15")).toMatchObject({
      kind: "apple-desktop", deviceName: "Apple", osFamily: null, osVersion: null,
    });
  });

  it.each([
    ["CriOS/145.0.1.2", "Google Chrome"],
    ["FxiOS/145.2", "Mozilla Firefox"],
    ["EdgiOS/145.1.2", "Microsoft Edge"],
    ["OPiOS/7.1", "Opera"],
  ])("labels %s directly and retains the explicit OS token", (product, browser) => {
    expect(parseSessionDevice(appleMobile("iPhone; CPU iPhone OS 27_1_3 like Mac OS X", product))).toMatchObject({
      kind: "iphone", osFamily: "iOS", osVersion: "27.1.3", browser,
    });
  });

  it("keeps an exact explicitly reported desktop OS version", () => {
    expect(parseSessionDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 26_3_1) AppleWebKit/605.1.15 Version/26.3 Safari/605.1.15")).toMatchObject({
      kind: "mac", osFamily: "macOS", osVersion: "26.3.1",
    });
    expect(parseSessionDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0")).toMatchObject({
      kind: "mac", osFamily: "macOS", osVersion: null,
    });
  });

  it("does not turn reduced Android or Windows tokens into hardware or exact OS versions", () => {
    expect(parseSessionDevice("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/145.0.0.0 Mobile Safari/537.36")).toMatchObject({
      kind: "android", deviceName: "Android", osFamily: "Android", osVersion: null, browserVersion: "145",
    });
    expect(parseSessionDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/145.0.0.0 Safari/537.36 Edg/145.0.1.2")).toMatchObject({
      kind: "windows", osFamily: "Windows", osVersion: null, browser: "Microsoft Edge",
    });
  });

  it("keeps explicit newer Android versions and distinguishes ChromeOS and Linux architecture", () => {
    expect(parseSessionDevice("Mozilla/5.0 (Linux; Android 16; Pixel Example) AppleWebKit/537.36 Chrome/145.0.0.0 Mobile Safari/537.36 EdgA/145.0.1.2")).toMatchObject({
      kind: "android", deviceName: "Google Pixel", osVersion: "16", browser: "Microsoft Edge",
    });
    expect(parseSessionDevice("Mozilla/5.0 (X11; CrOS x86_64 15000.0.0) Chrome/145.0.0.0")).toMatchObject({ kind: "chromeos" });
    expect(parseSessionDevice("Mozilla/5.0 (X11; Linux aarch64; rv:145.0) Firefox/145.0").osFamily).toBe("Linux");
  });

  it("treats a WebKit-only mobile UA as a device hint without guessing its browser or frozen OS", () => {
    expect(parseSessionDevice(appleMobile("iPhone; CPU iPhone OS 18_7 like Mac OS X", ""))).toMatchObject({
      kind: "iphone", osFamily: "iOS", osVersion: null, browser: null,
    });
  });

  it("returns no identity when the recorded UA is absent", () => {
    expect(parseSessionDevice(null)).toEqual({
      kind: "unknown", deviceName: null, osFamily: null, osVersion: null, browser: null, browserVersion: null,
    });
  });
});
