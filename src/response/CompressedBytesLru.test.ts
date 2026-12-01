import { describe, expect, test } from "bun:test"
import { CompressedBytesLru } from "./CompressedBytesLru.js"

const bytesOf = (size: number) => new Uint8Array(size)

describe("CompressedBytesLru", () => {
  test("a second request for a key is a hit and does not load again", async () => {
    const cache = new CompressedBytesLru(1024)
    let loads = 0
    const load = async () => {
      loads++
      return bytesOf(10)
    }
    await cache.getOrCreate("a", load)
    await cache.getOrCreate("a", load)
    expect(loads).toBe(1)
    expect(cache.loadCount).toBe(1)
  })

  test("concurrent first requests share one in-flight load", async () => {
    const cache = new CompressedBytesLru(1024)
    let release: (value: Uint8Array) => void = () => {}
    let loads = 0
    const load = () => {
      loads++
      return new Promise<Uint8Array>((resolve) => {
        release = resolve
      })
    }
    const first = cache.getOrCreate("a", load)
    const second = cache.getOrCreate("a", load)
    release(bytesOf(4))
    expect((await first)?.byteLength).toBe(4)
    expect((await second)?.byteLength).toBe(4)
    expect(loads).toBe(1)
  })

  test("evicts the least recently used entries past the byte bound", async () => {
    const cache = new CompressedBytesLru(100)
    await cache.getOrCreate("a", async () => bytesOf(40))
    await cache.getOrCreate("b", async () => bytesOf(40))
    await cache.getOrCreate("a", async () => bytesOf(40))
    await cache.getOrCreate("c", async () => bytesOf(40))
    expect(cache.totalBytes).toBeLessThanOrEqual(100)
    let reloaded = 0
    await cache.getOrCreate("b", async () => {
      reloaded++
      return bytesOf(40)
    })
    expect(reloaded).toBe(1)
  })

  test("a failed load is forgotten so the next request retries", async () => {
    const cache = new CompressedBytesLru(100)
    await expect(
      cache.getOrCreate("a", async () => {
        throw new Error("disk")
      }),
    ).rejects.toThrow("disk")
    expect(await cache.getOrCreate("a", async () => bytesOf(3))).toHaveProperty("byteLength", 3)
    expect(cache.loadCount).toBe(2)
  })
})

describe("CompressedBytesLru null results", () => {
  test("a null result (identity) is not kept, so the next request loads again", async () => {
    const cache = new CompressedBytesLru(1024)
    let loads = 0
    const load = async () => {
      loads++
      return null
    }
    await cache.getOrCreate("small", load)
    await cache.getOrCreate("small", load)
    expect(loads).toBe(2)
    expect(cache.totalBytes).toBe(0)
  })
})
