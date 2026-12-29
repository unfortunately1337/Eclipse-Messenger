import { schedulePanelIdle } from "./panel-work";

/** Memory is current immediately; durable snapshots wait until navigation settles. */
export function deferCacheWrite(write: () => void) {
  let finished = false;
  let stop = () => {};
  function detach() {
    window.removeEventListener("pagehide", flush);
    window.removeEventListener("eclipse:caches-cleared", cancel);
  }
  function cancel() {
    if (finished) return;
    finished = true; stop(); detach();
  }
  function flush() {
    if (finished) return;
    finished = true; stop(); detach(); write();
  }
  stop = schedulePanelIdle(flush);
  window.addEventListener("pagehide", flush);
  window.addEventListener("eclipse:caches-cleared", cancel);
  return cancel;
}
