import { expect, it, vi } from "vitest";
import { createSettingsHistory } from "./use-settings-history";

function setup() {
  const events = new EventTarget();
  const entries: unknown[] = [{ chat: "saved" }];
  let index = 0;
  const go = vi.fn((delta: number) => {
    queueMicrotask(() => {
      index += delta;
      if (index < 0) throw new Error("Left messenger");
      events.dispatchEvent(new Event("popstate"));
    });
  });
  const win = Object.assign(events, { history: {
    get state() { return entries[index]; },
    pushState(data: unknown) { entries.splice(++index, Infinity, data); },
    go,
  } });
  const nav = createSettingsHistory(win as unknown as Window);
  const close = vi.fn();
  const drawer = (depth: number) => nav.add("drawer", {depth, back: close});
  return { nav, drawer, close, go, events, index: () => index };
}

it("does not dismiss a second page when a header arrow consumes a history entry", async () => {
  const { drawer, index, go, close } = setup();
  drawer(3);
  await Promise.resolve();
  expect(index()).toBe(3);
  drawer(2);
  await Promise.resolve();
  await Promise.resolve();
  expect(close).not.toHaveBeenCalled();
  expect(index()).toBe(2);
  go(-1);
  await Promise.resolve();
  expect(close).toHaveBeenCalledOnce();
  drawer(1);
  await Promise.resolve();
  expect(index()).toBe(1);
  drawer(0);
  await Promise.resolve();
  await Promise.resolve();
  expect(index()).toBe(0);
  expect(close).toHaveBeenCalledOnce();
});

it("dismisses a folder subpage before the drawer and preserves the profile underneath", async () => {
  const { nav, drawer, close, go, index } = setup();
  const folder = vi.fn(), profile = vi.fn();
  nav.add("profile", {depth: 1, back: profile});
  drawer(2);
  const remove = nav.add("folders", {depth: 1, back: folder});
  await Promise.resolve();
  go(-1);
  await Promise.resolve();
  expect(folder).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  remove();
  drawer(0);
  await Promise.resolve();
  await Promise.resolve();
  expect(index()).toBe(1);
  expect(profile).not.toHaveBeenCalled();
  go(-1);
  await Promise.resolve();
  expect(profile).toHaveBeenCalledOnce();
});

it("keeps a newly opened section when the previous arrow is still settling", async () => {
  const { drawer, close, index } = setup();
  drawer(2);
  await Promise.resolve();
  drawer(1);
  await Promise.resolve();
  drawer(2);
  await Promise.resolve();
  await Promise.resolve();
  expect(close).not.toHaveBeenCalled();
  expect(index()).toBe(2);
});

it("an inward edge swipe dismisses only the current pane", async () => {
  const {drawer,close,events,index}=setup();
  drawer(2);
  await Promise.resolve();
  const start = Object.assign(new Event("touchstart"), {touches:[{clientX:8,clientY:100}]});
  const end = Object.assign(new Event("touchend",{cancelable:true}), {changedTouches:[{clientX:110,clientY:105}]});
  events.dispatchEvent(start); events.dispatchEvent(end);
  await Promise.resolve();
  expect(index()).toBe(1);
  expect(close).toHaveBeenCalledOnce();
});
