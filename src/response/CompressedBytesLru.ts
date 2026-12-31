type CacheEntry = {
  readonly promise: Promise<Uint8Array | null>
  bytes: number
  settled: boolean
}

export class CompressedBytesLru {
  readonly #maxBytes: number
  readonly #entries = new Map<string, CacheEntry>()
  #totalBytes = 0
  #loadCount = 0

  constructor(maxBytes: number) {
    this.#maxBytes = maxBytes
  }

  get loadCount(): number {
    return this.#loadCount
  }

  get totalBytes(): number {
    return this.#totalBytes
  }

  getOrCreate(key: string, load: () => Promise<Uint8Array | null>): Promise<Uint8Array | null> {
    const existing = this.#entries.get(key)
    if (existing !== undefined) {
      this.#entries.delete(key)
      this.#entries.set(key, existing)
      return existing.promise
    }
    this.#loadCount++
    const promise = load().then(
      (bytes) => {
        this.#settle(key, entry, bytes)
        return bytes
      },
      (error: unknown) => {
        if (this.#entries.get(key) === entry) this.#entries.delete(key)
        throw error
      },
    )
    const entry: CacheEntry = { promise, bytes: 0, settled: false }
    this.#entries.set(key, entry)
    return promise
  }

  #settle(key: string, entry: CacheEntry, bytes: Uint8Array | null): void {
    entry.settled = true
    entry.bytes = bytes?.byteLength ?? 0
    if (this.#entries.get(key) !== entry) return
    if (bytes === null) {
      this.#entries.delete(key)
      return
    }
    this.#totalBytes += entry.bytes
    this.#evict()
  }

  #evict(): void {
    for (const [key, entry] of this.#entries) {
      if (this.#totalBytes <= this.#maxBytes) return
      if (!entry.settled) continue
      this.#entries.delete(key)
      this.#totalBytes -= entry.bytes
    }
  }
}
