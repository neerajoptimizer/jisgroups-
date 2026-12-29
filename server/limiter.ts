/** Counts events per key in a fixed window (in memory: the API runs as one process). */
export class Limiter {
  private hits = new Map<string, { n: number; t: number }>();
  constructor(
    private max: number,
    private windowMs: number,
  ) {}
  count(key: string) {
    const h = this.hits.get(key);
    return h && Date.now() - h.t < this.windowMs ? h.n : 0;
  }
  add(key: string) {
    const now = Date.now();
    const h = this.hits.get(key);
    if (h && now - h.t < this.windowMs) return ++h.n;
    if (this.hits.size > 10_000) this.hits.clear();
    this.hits.set(key, { n: 1, t: now });
    return 1;
  }
  over(key: string) {
    return this.count(key) >= this.max;
  }
}
