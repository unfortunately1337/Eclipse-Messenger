import { afterEach, expect, it, vi } from "vitest";
import { observeChatAppearance, type ObserveChatAppearanceContext } from "./chat-lifecycle";
import { LIVE_BACKGROUND_STORAGE_KEY, updateLiveBackgroundSettings } from "@/lib/client/live-background";
afterEach(() => vi.unstubAllGlobals());
it("feeds the glass toggle back to settings on enable, disable and another tab's update", () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key,value); }, removeItem: (key: string) => { values.delete(key); } };
  const events = new EventTarget();
  vi.stubGlobal("window", Object.assign(events, { localStorage: storage, sessionStorage: storage }));
  let glass = false;
  const context: ObserveChatAppearanceContext = { setLiveBackgroundPreset:vi.fn(), setLiveBackgroundOpacity:vi.fn(), setLiveBackgroundMotionSpeed:vi.fn(), setMessageThemeEnabled:vi.fn(), setTransparentVisual:vi.fn(), setGlassMessages: value => { glass = typeof value === "function" ? value(glass) : value; }, setCustomTheme:vi.fn(), setCustomThemeEnabled:vi.fn() };
  const stop = observeChatAppearance(context);
  try {
    expect(glass).toBe(false);
    updateLiveBackgroundSettings({glassMessages:true}); expect(glass).toBe(true);
    updateLiveBackgroundSettings({glassMessages:false}); expect(glass).toBe(false);
    storage.setItem(LIVE_BACKGROUND_STORAGE_KEY, JSON.stringify({storageVersion:2,glassMessages:true}));
    events.dispatchEvent(Object.assign(new Event("storage"), { key: LIVE_BACKGROUND_STORAGE_KEY }));
    expect(glass).toBe(true);
  } finally { stop(); }
});
