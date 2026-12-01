import { describe, expect, test } from "bun:test"
import { Hono } from "hono"
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { staticResponseCreate } from "../static/staticResponseCreate.js"
import { staticMarkerPending } from "../static/staticMarkerPending.js"
import { CompressedBytesLru } from "./CompressedBytesLru.js"
import { responseOptimizeMiddleware } from "./responseOptimizeMiddleware.js"

/** App with the optimize middleware and a counting cache, serving static files through the marker path. */
function staticAppCreate(files: Record<string, string>, cache: CompressedBytesLru) {
  const clientRoot = mkdtempSync(join(tmpdir(), "bun-pages-static-cache-"))
  for (const [name, content] of Object.entries(files)) {
    const path = join(clientRoot, name)
    mkdirSync(join(path, ".."), { recursive: true })
    writeFileSync(path, content)
    utimesSync(path, new Date("2020-01-01T00:00:00Z"), new Date("2020-01-01T00:00:00Z"))
  }
  const app = new Hono()
  app.use(responseOptimizeMiddleware({}, cache))
  app.all("*", async (c) => {
    const response = await staticResponseCreate(clientRoot, c.req.path, "", c.req.method, {
      validators: true,
      marker: true,
    })
    return response ?? c.text("miss", 404)
  })
  return { app, clientRoot }
}

const js = "export const value = 1\n".repeat(500)

describe("static compressed cache", () => {
  test("a second request for the same file and encoding is served from the cache", async () => {
    const cache = new CompressedBytesLru(64 * 1024 * 1024)
    const { app } = staticAppCreate({ "/app.js": js }, cache)
    const first = await app.request("https://example.de/app.js", { headers: { "Accept-Encoding": "br" } })
    expect(first.headers.get("Content-Encoding")).toBe("br")
    expect(cache.loadCount).toBe(1)
    const second = await app.request("https://example.de/app.js", { headers: { "Accept-Encoding": "br" } })
    expect(second.headers.get("Content-Encoding")).toBe("br")
    expect(cache.loadCount).toBe(1)
    expect(new Uint8Array(await second.arrayBuffer()).byteLength).toBe(Number(second.headers.get("Content-Length")))
  })

  test("each encoding is its own cache entry", async () => {
    const cache = new CompressedBytesLru(64 * 1024 * 1024)
    const { app } = staticAppCreate({ "/app.js": js }, cache)
    await app.request("https://example.de/app.js", { headers: { "Accept-Encoding": "br" } })
    await app.request("https://example.de/app.js", { headers: { "Accept-Encoding": "gzip" } })
    await app.request("https://example.de/app.js", { headers: { "Accept-Encoding": "zstd" } })
    expect(cache.loadCount).toBe(3)
  })

  test("concurrent first requests share one compression", async () => {
    const cache = new CompressedBytesLru(64 * 1024 * 1024)
    const { app } = staticAppCreate({ "/app.js": js }, cache)
    const responses = await Promise.all(
      Array.from({ length: 6 }, () =>
        app.request("https://example.de/app.js", { headers: { "Accept-Encoding": "gzip" } }),
      ),
    )
    for (const response of responses) expect(response.headers.get("Content-Encoding")).toBe("gzip")
    expect(cache.loadCount).toBe(1)
  })

  test("a changed file gets a new key and is compressed again", async () => {
    const cache = new CompressedBytesLru(64 * 1024 * 1024)
    const { app, clientRoot } = staticAppCreate({ "/app.js": js }, cache)
    await app.request("https://example.de/app.js", { headers: { "Accept-Encoding": "gzip" } })
    writeFileSync(join(clientRoot, "app.js"), `${js}// changed\n`)
    utimesSync(join(clientRoot, "app.js"), new Date("2021-01-01T00:00:00Z"), new Date("2021-01-01T00:00:00Z"))
    await app.request("https://example.de/app.js", { headers: { "Accept-Encoding": "gzip" } })
    expect(cache.loadCount).toBe(2)
  })

  test("the static marker is consumed, so the registry does not grow per request", async () => {
    const cache = new CompressedBytesLru(64 * 1024 * 1024)
    const { app } = staticAppCreate({ "/app.js": js }, cache)
    const before = staticMarkerPending.size
    for (let index = 0; index < 5; index++) {
      await app.request("https://example.de/app.js", { headers: { "Accept-Encoding": "br" } })
    }
    expect(staticMarkerPending.size).toBe(before)
  })

  test("a HEAD request never compresses or loads the cache", async () => {
    const cache = new CompressedBytesLru(64 * 1024 * 1024)
    const { app } = staticAppCreate({ "/app.js": js }, cache)
    const head = await app.request("https://example.de/app.js", {
      method: "HEAD",
      headers: { "Accept-Encoding": "br" },
    })
    expect(head.headers.get("Content-Encoding")).toBeNull()
    expect(head.headers.get("Vary")).toBe("Accept-Encoding")
    expect(cache.loadCount).toBe(0)
  })
})
