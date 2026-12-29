const jobs: Array<{ run: () => void }> = [];
let frame: number | null = null;
let wake: ReturnType<typeof setTimeout> | null = null;
let deferredUntil = 0;

function cancelFlush() {
  if (frame !== null) cancelAnimationFrame(frame);
  if (wake !== null) clearTimeout(wake);
  frame = null;
  wake = null;
}

function scheduleFlush() {
  if (!jobs.length || frame !== null || wake !== null) return;
  const delay = deferredUntil - performance.now();
  if (delay > 0) {
    wake = setTimeout(() => {
      wake = null;
      scheduleFlush();
    }, Math.ceil(delay));
  } else {
    frame = requestAnimationFrame(flush);
  }
}

/** Existing emoji keep playing; expensive new renderers wait for navigation. */
export function deferAnimationMounts(durationMs: number) {
  const deadline = performance.now() + durationMs;
  if (deadline <= deferredUntil) return;
  deferredUntil = deadline;
  cancelFlush();
  scheduleFlush();
}

function flush() {
  frame = null;
  const started = performance.now();
  let now = started;
  while (jobs.length && now >= deferredUntil && now - started < 4) {
    jobs.shift()!.run();
    now = performance.now();
  }
  scheduleFlush();
}

/** Keep vector renderer construction out of a single long Promise microtask burst. */
export function scheduleAnimationMount(run: () => void) {
  const job = { run };
  jobs.push(job);
  scheduleFlush();
  return () => {
    const index = jobs.indexOf(job);
    if (index !== -1) jobs.splice(index, 1);
    if (!jobs.length) cancelFlush();
  };
}
