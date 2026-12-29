import { expect, it, vi } from "vitest";
import { claimGiftArrival, isGiftArrivalPending, queueGiftArrival, watchGiftArrival } from "./gift-arrivals";

it("keeps a gift pending while no row is mounted, and never replays a claimed receipt after recycling", () => {
  const viewer = "recycling-viewer";
  queueGiftArrival(viewer, "first");
  const waiting = vi.fn();
  const detach = watchGiftArrival(viewer, "first", waiting);
  expect(waiting).toHaveBeenCalledOnce();
  detach();

  const remount = vi.fn();
  const stop = watchGiftArrival(viewer, "first", remount);
  expect(remount).toHaveBeenCalledOnce();
  expect(claimGiftArrival(viewer, "first")).toBe(true);
  for (let i = 0; i < 160; i++) queueGiftArrival(viewer, "new-" + i);
  queueGiftArrival(viewer, "first");
  expect(remount).toHaveBeenCalledOnce();
  expect(isGiftArrivalPending(viewer, "first")).toBe(false);
  expect(claimGiftArrival(viewer, "first")).toBe(false);
  stop();
});

it("does not share played status across viewer accounts", () => {
  queueGiftArrival("account:one", "receipt");
  expect(claimGiftArrival("account:one", "receipt")).toBe(true);
  queueGiftArrival("account", "one:receipt");
  expect(isGiftArrivalPending("account", "one:receipt")).toBe(true);
});
