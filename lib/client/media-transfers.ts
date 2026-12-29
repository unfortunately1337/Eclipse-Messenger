/** One bounded queue shared by encrypted attachments and retained avatars.
 * Bulk video cannot occupy every slot needed by visible images. Explicit user
 * actions can promote an existing queued transfer without a second request.
 */
export type MediaPriority = "interactive" | "image" | "background";
type Transfer = {
  key: string; priority: MediaPriority; bulk: boolean; order: number;
  controller: AbortController; started: boolean;
  run: (signal: AbortSignal) => Promise<unknown>;
  resolve: (value: unknown) => void; reject: (reason: unknown) => void;
  promise: Promise<unknown>;
};
const ranks: Record<MediaPriority, number> = { interactive: 0, image: 1, background: 2 };
const cancelled = () => new DOMException("Media transfer cancelled", "AbortError");

export class MediaTransferQueue {
  private jobs = new Map<string, Transfer>();
  private active = 0;
  private bulkActive = 0;
  private order = 0;
  private preferredRun = 0;
  constructor(private concurrency = 4, private bulkConcurrency = 2, private maxQueued = 256) {}

  schedule<T>(key: string, run: (signal: AbortSignal) => Promise<T>, priority: MediaPriority = "image", bulk = false): Promise<T> {
    const existing = this.jobs.get(key);
    if (existing) { this.promote(key, priority); return existing.promise as Promise<T>; }
    if ([...this.jobs.values()].filter(job => !job.started).length >= this.maxQueued) return Promise.reject(new Error("Media transfer queue full"));
    let resolve!: (value: unknown) => void, reject!: (reason: unknown) => void;
    const promise = new Promise<unknown>((yes, no) => { resolve = yes; reject = no; });
    const job: Transfer = { key, run, priority, bulk, order: this.order++, controller: new AbortController(), started: false, resolve, reject, promise };
    this.jobs.set(key, job);
    this.drain();
    return promise as Promise<T>;
  }

  promote(key: string, priority: MediaPriority) {
    const job = this.jobs.get(key);
    if (job && ranks[priority] < ranks[job.priority]) { job.priority = priority; this.drain(); }
  }

  clear() {
    this.cancelWhere(() => true);
  }

  cancelWhere(predicate: (key: string) => boolean) {
    for (const [key, job] of this.jobs) {
      if (!predicate(key)) continue;
      job.controller.abort();
      this.jobs.delete(key);
      if (!job.started) job.reject(cancelled());
    }
    // Running transfers retain their slots until their finally blocks finish.
    // Clearing a cache cannot temporarily exceed the memory/network limits.
  }

  private drain() {
    while (this.active < this.concurrency) {
      const waiting = [...this.jobs.values()].filter(job => !job.started && (!job.bulk || this.bulkActive < this.bulkConcurrency));
      if (!waiting.length) return;
      waiting.sort((a, b) => ranks[a.priority] - ranks[b.priority] || a.order - b.order);
      // Bounded priority starvation: after eight preferred starts, admit the
      // oldest eligible background transfer, unless a user action is waiting.
      const job = waiting[0].priority !== "interactive" && this.preferredRun >= 8
        ? waiting.reduce((oldest, entry) => entry.order < oldest.order ? entry : oldest) : waiting[0];
      this.preferredRun = job.priority === "background" ? 0 : this.preferredRun + 1;
      job.started = true;
      this.active++;
      if (job.bulk) this.bulkActive++;
      // Run immediately, like fetch(), so playback starts in the initiating turn.
      let work: Promise<unknown>;
      try { work = job.run(job.controller.signal); } catch (error) { work = Promise.reject(error); }
      void work.then(value => job.controller.signal.aborted ? job.reject(cancelled()) : job.resolve(value),
        error => job.reject(job.controller.signal.aborted ? cancelled() : error)).finally(() => {
        if (this.jobs.get(job.key) === job) this.jobs.delete(job.key);
        this.active--;
        if (job.bulk) this.bulkActive--;
        this.drain();
      });
    }
  }
}

export const mediaTransfers = new MediaTransferQueue();
