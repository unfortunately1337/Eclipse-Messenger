import { expect, it, vi } from "vitest";
import { MediaTransferQueue } from "./media-transfers";

function held() {
  let finish!: (value?: unknown) => void;
  const run = vi.fn(() => new Promise<unknown>(resolve => { finish = resolve; }));
  return { run, finish: () => finish() };
}

it("reserves capacity for images while large videos are stalled", async () => {
  const queue = new MediaTransferQueue(), videos = Array.from({ length: 6 }, held), photo = held();
  const jobs = videos.map((job, index) => queue.schedule(`video:${index}`, job.run, "background", true));
  const image = queue.schedule("photo", photo.run);
  expect(videos.filter(job => job.run.mock.calls.length)).toHaveLength(2);
  expect(photo.run).toHaveBeenCalledOnce();
  photo.finish(); await image;
  for (const video of videos) { await vi.waitFor(() => expect(video.run).toHaveBeenCalledOnce()); video.finish(); }
  await Promise.all(jobs);
});

it("promotes a user-selected queued file without a duplicate download", async () => {
  const queue = new MediaTransferQueue(1, 1), first = held(), old = held(), chosen = held();
  const a = queue.schedule("first", first.run);
  const b = queue.schedule("old", old.run, "background");
  const c = queue.schedule("chosen", chosen.run, "background");
  expect(queue.schedule("chosen", chosen.run, "interactive")).toBe(c);
  first.finish(); await a;
  await vi.waitFor(() => expect(chosen.run).toHaveBeenCalledOnce()); expect(old.run).not.toHaveBeenCalled();
  chosen.finish(); await c;
  await vi.waitFor(() => expect(old.run).toHaveBeenCalledOnce()); old.finish(); await b;
});

it("cancels queued account work and admits a fresh request for the same identity", async () => {
  const queue = new MediaTransferQueue(1, 1), first = held(), old = held(), fresh = held();
  const a = queue.schedule("first", first.run).catch(error => error.name);
  const b = queue.schedule("same", old.run).catch(error => error.name);
  queue.clear(); expect(await b).toBe("AbortError"); expect(old.run).not.toHaveBeenCalled();
  const c = queue.schedule("same", fresh.run);
  expect(fresh.run).not.toHaveBeenCalled(); // old work retains its slot until settled
  first.finish(); expect(await a).toBe("AbortError");
  await vi.waitFor(() => expect(fresh.run).toHaveBeenCalledOnce()); fresh.finish(); await c;
});

it("bounds queued work and releases slots after errors", async () => {
  const queue = new MediaTransferQueue(1, 1, 1), first = held(), next = held();
  const a = queue.schedule("first", first.run), b = queue.schedule("next", next.run);
  await expect(queue.schedule("overflow", async () => {})).rejects.toThrow("queue full");
  first.finish(); await a; await vi.waitFor(() => expect(next.run).toHaveBeenCalledOnce()); next.finish(); await b;
  await expect(queue.schedule("throws", async () => { throw Error("failed"); })).rejects.toThrow("failed");
  await expect(queue.schedule("recovered", async () => "ok")).resolves.toBe("ok");
});

it("does not starve old background work behind a stream of images", async () => {
  const queue = new MediaTransferQueue(1, 1), first = held(), order: string[] = [];
  const a = queue.schedule("first", first.run);
  const background = queue.schedule("old", async () => { order.push("background"); }, "background");
  const images = Array.from({ length: 20 }, (_, i) => queue.schedule(`image:${i}`, async () => { order.push(`image:${i}`); }));
  first.finish(); await Promise.all([a, background, ...images]);
  expect(order.indexOf("background")).toBeLessThanOrEqual(8);
});
