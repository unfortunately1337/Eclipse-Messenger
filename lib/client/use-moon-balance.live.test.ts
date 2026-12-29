import { afterEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  mounted: [] as Array<{ read: () => unknown; change: ReturnType<typeof vi.fn>; stop: () => void }>,
  events: new Map<string, Map<string, (data: unknown) => void>>(),
  http: vi.fn(),
}));
vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useCallback: <T,>(callback: T) => callback,
  useSyncExternalStore: (subscribe: (cb: () => void) => () => void, read: () => unknown) => {
    const change = vi.fn();
    fixture.mounted.push({ read, change, stop: subscribe(change) });
    return read();
  },
}));
vi.mock("./http", () => ({ apiRequest: fixture.http }));
vi.mock("./realtime/connection", () => ({
  acquireRealtime: (owner: string) => {
    const handlers = new Map<string, (data: unknown) => void>();
    fixture.events.set(owner, handlers);
    return { bind: (name: string, handler: (data: unknown) => void) => handlers.set(name, handler),
      disconnect: () => fixture.events.delete(owner) };
  },
}));
import { confirmMoonWallet, useMoonBalance } from "./use-moon-balance";

afterEach(() => {
  for (const entry of fixture.mounted.splice(0)) entry.stop();
  fixture.http.mockReset();
  fixture.events.clear();
  vi.unstubAllGlobals();
});

it("applies committed gift responses and private stream echoes immediately, rejecting old/in-flight and other account state", async () => {
  const window = new EventTarget();
  let active = "fixture-wallet";
  vi.stubGlobal("window", window);
  vi.stubGlobal("localStorage", { getItem: () => active });
  let old!: (snapshot: unknown) => void;
  fixture.http.mockImplementationOnce(() => new Promise(resolve => { old = resolve; }));
  useMoonBalance(true, active);
  await Promise.resolve();
  const surface = fixture.mounted[0];
  const handlers = fixture.events.get(active)!;
  const snapshot = (balance: number, revision: string, userId = active) => ({ balance, revision, userId });

  expect(surface.read()).toMatchObject({ balance: null });
  confirmMoonWallet(active, snapshot(175, "9007199254740993"));
  expect(surface.read()).toMatchObject({ balance: 175, historyVersion: 1 });
  handlers.get("message:new")?.({ wallet: snapshot(175, "9007199254740993") });
  expect(surface.change).toHaveBeenCalledTimes(1);

  old(snapshot(200, "9007199254740992"));
  await Promise.resolve(); await Promise.resolve();
  expect(surface.read()).toMatchObject({ balance: 175, historyVersion: 1 });
  handlers.get("gifts:changed")?.({ wallet: snapshot(197, "9007199254740994") });
  handlers.get("message:new")?.({ wallet: snapshot(175, "9007199254740993") });
  handlers.get("gifts:changed")?.({ wallet: snapshot(99, "9999999999999999", "other") });
  expect(surface.read()).toMatchObject({ balance: 197, historyVersion: 2 });
  expect(fixture.http).toHaveBeenCalledTimes(1);

  const oldAccount = active;
  active = "other";
  fixture.http.mockResolvedValue(snapshot(0, "0"));
  window.dispatchEvent(Object.assign(new Event("storage"), { key: "eclipse:active-user-id" }));
  handlers.get("gifts:changed")?.({ wallet: snapshot(313, "9007199254740995", oldAccount) });
  expect(surface.read()).toMatchObject({ balance: null });
});
