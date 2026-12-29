// Passive presentation of the UA already recorded at sign-in, not verified device identity.
export type SessionDeviceKind =
  | "iphone" | "ipad" | "ipod" | "apple-mobile" | "apple-desktop" | "mac" | "vision"
  | "android" | "windows" | "windows-phone" | "chromeos" | "linux" | "unknown";

export type SessionDevice = {
  kind: SessionDeviceKind;
  deviceName: string | null;
  osFamily: string | null;
  osVersion: string | null;
  browser: string | null;
  browserVersion: string | null;
};

const normalizeVersion = (value: string | undefined) => value?.replaceAll("_", ".") ?? null;
const products: ReadonlyArray<[RegExp, string]> = [
  [/\b(?:edgios|edga|edg|edge)\/(\d+(?:\.\d+)*)/iu, "Microsoft Edge"],
  [/\b(?:opr|opios|opt|opera|Opera Mini|Opera Mobi)\/(\d+(?:\.\d+)*)/iu, "Opera"],
  [/\byabrowser\/(\d+(?:\.\d+)*)/iu, "Яндекс Браузер"],
  [/\bsamsungbrowser\/(\d+(?:\.\d+)*)/iu, "Samsung Internet"],
  [/\bvivaldi\/(\d+(?:\.\d+)*)/iu, "Vivaldi"],
  [/\bduckduckgo\/(\d+(?:\.\d+)*)/iu, "DuckDuckGo"],
  [/\b(?:fxios|firefox)\/(\d+(?:\.\d+)*)/iu, "Mozilla Firefox"],
  [/\b(?:crios|chrome)\/(\d+(?:\.\d+)*)/iu, "Google Chrome"],
  [/\bchromium\/(\d+(?:\.\d+)*)/iu, "Chromium"],
];

function parseBrowser(ua: string): Pick<SessionDevice, "browser" | "browserVersion"> {
  if (/\bandroid\b/iu.test(ua) && /;\s*wv\)/iu.test(ua)) return { browser: "Android WebView", browserVersion: null };
  for (const [product, browser] of products) {
    const version = ua.match(product)?.[1];
    if (version) return { browser, browserVersion: version.replace(/\.0\.0\.0$/u, "") };
  }
  const safariVersion = ua.match(/\bversion\/(\d+(?:\.\d+)*)/iu)?.[1];
  if (safariVersion && /\bsafari\/\d/iu.test(ua)) return { browser: "Apple Safari", browserVersion: safariVersion };
  return { browser: null, browserVersion: null };
}

export function parseSessionDevice(userAgent?: string | null): SessionDevice {
  const ua = (userAgent ?? "").slice(0, 1024).trim();
  const browser = parseBrowser(ua);
  const detected = (kind: SessionDeviceKind, deviceName: string | null, osFamily: string | null, osVersion: string | null = null): SessionDevice =>
    ({ kind, deviceName, osFamily, osVersion, ...browser });

  // Windows Phone included other mobile platform tokens for web compatibility.
  if (/\bwindows phone\b/iu.test(ua)) {
    return detected("windows-phone", "Windows Phone", "Windows Phone", normalizeVersion(ua.match(/\bwindows phone(?: os)? (\d+(?:\.\d+){0,4})/iu)?.[1]));
  }

  if (/\b(?:ipad|ipod|iphone)\b/iu.test(ua)) {
    const kind = /\bipad\b/iu.test(ua) ? "ipad" : /\bipod\b/iu.test(ua) ? "ipod" : "iphone";
    const version = normalizeVersion(ua.match(/\b(?:cpu (?:iphone )?os|iphone os) (\d+(?:[._]\d+){0,4})/iu)?.[1]);
    // Safari 26 freezes the pre-26 OS token; the Safari version is not the OS version.
    // 18.6/18.7 can also be ambiguous when a standalone WebKit UA omits its browser version.
    const safariMajor = browser.browser === "Apple Safari" ? Number(browser.browserVersion?.split(".")[0]) : 0;
    const frozen = Boolean(version && Number(version.split(".")[0]) < 26 && safariMajor >= 26)
      || (browser.browser === null && version !== null && /^18\.[67](?:\.\d+)*$/u.test(version));
    return detected(kind, kind === "ipad" ? "Apple iPad" : kind === "ipod" ? "Apple iPod touch" : "Apple iPhone",
      kind === "ipad" ? "iPadOS" : "iOS", frozen ? null : version);
  }

  if (/\bvisionos\b/iu.test(ua)) {
    return detected("vision", "Apple Vision", "visionOS", normalizeVersion(ua.match(/\bvisionos (\d+(?:[._]\d+){0,4})/iu)?.[1]));
  }

  if (/\bandroid\b/iu.test(ua)) {
    const model = /\bandroid \d+(?:\.\d+)*;\s*([^;)]+)/iu.exec(ua)?.[1] ?? "";
    const reduced = /\bandroid 10;\s*K[\s;)]/iu.test(ua);
    const deviceName = /\b(?:samsung|SM-[a-z0-9]+)/iu.test(model) ? "Samsung Galaxy"
      : /\bpixel\b/iu.test(model) ? "Google Pixel"
      : /\b(?:xiaomi|redmi)\b/iu.test(model) ? "Xiaomi"
      : /\b(?:huawei|honor)\b/iu.test(model) ? "Huawei" : "Android";
    return detected("android", deviceName, "Android",
      reduced ? null : normalizeVersion(ua.match(/\bandroid (\d+(?:\.\d+){0,4})/iu)?.[1]));
  }

  if (/\bwindows\b/iu.test(ua)) {
    const nt = ua.match(/\bwindows nt (\d+(?:\.\d+){0,4})/iu)?.[1];
    const legacy = ({ "6.3": "8.1", "6.2": "8", "6.1": "7", "6.0": "Vista" } as Record<string, string>)[nt ?? ""] ?? null;
    // 10.0 is shared by newer Windows releases and is not their product version.
    return detected("windows", "Windows PC", "Windows", legacy);
  }
  if (/\bcros\b/iu.test(ua)) return detected("chromeos", "Chromebook", "ChromeOS");
  if (/\b(?:macintosh|mac os x|macos)\b/iu.test(ua)) {
    const version = normalizeVersion(ua.match(/\b(?:mac os x|macos) (\d+(?:[._]\d+){0,4})/iu)?.[1]);
    const compatibility = version === null || ["10.15", "10.15.6", "10.15.7"].includes(version);
    if (/\b(?:crios|fxios|edgios|opios)\/\d/iu.test(ua) || /\bmobile\/[a-z0-9]/iu.test(ua)) return detected("apple-mobile", "Apple", null);
    // Safari on Mac and iPad desktop browsing may use the same Macintosh UA.
    if (compatibility && (browser.browser === "Apple Safari" || browser.browser === null)) return detected("apple-desktop", "Apple", null);
    return detected("mac", "Apple Mac", "macOS", compatibility ? null : version);
  }
  if (/\blinux\b/iu.test(ua)) {
    const name = ua.match(/\b(Ubuntu|Fedora|Debian|Arch Linux)\b/iu)?.[1].toLowerCase();
    const label = ({ ubuntu: "Ubuntu Linux", fedora: "Fedora Linux", debian: "Debian Linux", "arch linux": "Arch Linux" } as Record<string, string>)[name ?? ""] ?? "Linux";
    return detected("linux", "Linux PC", label);
  }
  return detected("unknown", null, null);
}
