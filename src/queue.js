// Concurrency-limited job queue with exponential backoff + live counters.
import { sleep } from './util.js';

export class JobQueue {
  constructor({ concurrency = 3, retries = 3, baseDelay = 800, onUpdate = () => {} } = {}) {
    Object.assign(this, { concurrency, retries, baseDelay, onUpdate });
    this.jobs = []; this.stats = { queued: 0, running: 0, done: 0, failed: 0, retried: 0 };
    this.cancelled = false;
  }
  cancel() { this.cancelled = true; }
  async run(items, worker) {
    this.stats = { queued: items.length, running: 0, done: 0, failed: 0, retried: 0 };
    this.cancelled = false; const results = []; let i = 0;
    const emit = () => this.onUpdate({ ...this.stats });
    emit();
    const loop = async () => {
      while (i < items.length && !this.cancelled) {
        const item = items[i++]; this.stats.queued--; this.stats.running++; emit();
        let ok = false;
        for (let a = 0; a <= this.retries && !this.cancelled; a++) {
          try { results.push({ item, value: await worker(item) }); ok = true; break; }
          catch (e) {
            const retryable = !e.status || e.status === 429 || e.status >= 500;
            if (a < this.retries && retryable) { this.stats.retried++; emit(); await sleep(this.baseDelay * 2 ** a + Math.random() * 200); }
            else { results.push({ item, error: e }); break; }
          }
        }
        this.stats.running--; ok ? this.stats.done++ : this.stats.failed++; emit();
      }
    };
    await Promise.all(Array.from({ length: this.concurrency }, loop));
    return results;
  }
}
