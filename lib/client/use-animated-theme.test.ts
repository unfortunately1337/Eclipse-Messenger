import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("./animation-playback-priority", () => ({ suspendAnimationPlayback: vi.fn() }));
vi.mock("./animation-mount-queue", () => ({ deferAnimationMounts: vi.fn() }));

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("innerWidth", 397); vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("coarse") }));
});
afterEach(() => vi.unstubAllGlobals());

it("reveals the actual interface on touch devices without a solid-colour cover or delaying the theme", async () => {
  const finished = Promise.resolve(), cancel = vi.fn(), animate = vi.fn((..._args: unknown[]) => ({ finished, cancel }));
  const startViewTransition = vi.fn((update: () => void) => { update(); return { ready: Promise.resolve(), skipTransition: vi.fn() }; });
  vi.stubGlobal("document", { startViewTransition, documentElement: { animate } });
  const { animateThemeChange } = await import("./use-animated-theme");
  const apply = vi.fn();
  animateThemeChange("dark", "light", 20, 40, apply);
  expect(apply).toHaveBeenCalledWith("dark");
  expect(startViewTransition).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(animate).toHaveBeenCalledOnce());
  expect(animate.mock.calls[0]).toMatchObject([expect.anything(), { duration: 320, pseudoElement: "::view-transition-new(root)" }]);
});

it("applies immediately without a blank overlay when transitions are unavailable or motion is reduced", async () => {
  vi.stubGlobal("document", {});
  const { animateThemeChange } = await import("./use-animated-theme");
  const apply = vi.fn();
  animateThemeChange("dark", "light", 0, 0, apply);
  expect(apply).toHaveBeenCalledOnce();
  const start = vi.fn();
  vi.stubGlobal("document", { startViewTransition: start });
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  animateThemeChange("light", "dark", 0, 0, apply);
  expect(apply).toHaveBeenCalledTimes(2);
  expect(start).not.toHaveBeenCalled();
});

it("does not let an older transition commit after another theme has been selected", async () => {
  const callbacks: Array<() => void> = [];
  const startViewTransition = vi.fn((update: () => void) => { callbacks.push(update); return { ready: new Promise(() => {}), skipTransition: vi.fn() }; });
  vi.stubGlobal("document", { startViewTransition });
  const { animateThemeChange } = await import("./use-animated-theme");
  const apply = vi.fn();
  animateThemeChange("dark", "light", 20, 40, apply);
  animateThemeChange("light", "dark", 20, 40, apply);
  callbacks[0](); callbacks[1]();
  expect(apply.mock.calls).toEqual([["light"]]);
});
