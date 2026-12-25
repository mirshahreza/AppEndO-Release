/** How many request paths a route registry remembers; paths with ids, and unknown paths, are endless. */
export const MAX_CACHED_ROUTE_MATCHES = 2_000;

/** A string-keyed cache with a size limit: when it is full, the entry used longest ago leaves. */
export class BoundedCache<TValue> {
  private readonly entries = new Map<string, TValue>();

  constructor(private readonly maxEntries: number) {}

  get size(): number {
    return this.entries.size;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  get(key: string): TValue | undefined {
    const value = this.entries.get(key);
    if (value !== undefined) {
      this.entries.delete(key);
      this.entries.set(key, value);
    }
    return value;
  }

  set(key: string, value: TValue): void {
    this.entries.delete(key);
    this.entries.set(key, value);
    if (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next();
      if (!oldest.done) this.entries.delete(oldest.value);
    }
  }

  clear(): void {
    this.entries.clear();
  }
}
