const listeners = new Set<() => void>();
let suspended = false;
let resumeAt = 0;
let resumeTimer: ReturnType<typeof setTimeout> | undefined;

export const isAnimationPlaybackSuspended = () => suspended;

/** Give a short navigation transition priority over vector frame rendering. */
export function suspendAnimationPlayback(durationMs: number) {
  const deadline = Date.now() + durationMs;
  if (suspended && deadline <= resumeAt) return;
  if (resumeTimer !== undefined) clearTimeout(resumeTimer);
  const changed = !suspended;
  suspended = true;
  resumeAt = deadline;
  resumeTimer = setTimeout(() => {
    resumeTimer = undefined;
    suspended = false;
    resumeAt = 0;
    for (const notify of listeners) notify();
  }, durationMs);
  if (changed) for (const notify of listeners) notify();
}

export function watchAnimationPlaybackPriority(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (!listeners.size) {
      if (resumeTimer !== undefined) clearTimeout(resumeTimer);
      resumeTimer = undefined;
      suspended = false;
      resumeAt = 0;
    }
  };
}
