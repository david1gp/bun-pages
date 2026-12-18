import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { brotliDecompressSync } from "node:zlib"
import type { BunPagesConfig } from "../BunPagesConfig.js"
import { bunPagesCreate } from "../bunPagesCreate.js"

function clientRootCreate(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "bun-pages-head-as-get-"))
  for (const [name, content] of Object.entries(files)) {
    const path = join(dir, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
  }
  return dir
}

const html = "<!doctype html><p>" + "compressible markup for the head answer ".repeat(300) + "</p>"
const js = "export const value = 1\n".repeat(500)
const pageHeaders = { "Content-Type": "text/html; charset=utf-8" }

/** SSR answers `/page` and 404s every other path, so static files are served by the static step, as in production. */
function appCreate(config: Partial<BunPagesConfig> = {}) {
  return bunPagesCreate({
    clientRoot: clientRootCreate({ "/app.js": js, "/about.html": html }),
    ssrFetch: (request) =>
      new URL(request.url).pathname === "/page"
        ? new Response(html, { headers: pageHeaders })
        : new Response("gone", { status: 404 }),
    ...config,
  })
}

/**
 * Representation headers that must match between HEAD and GET. `Content-Length` is compared separately: an identity
 * 200 GET streams without one, while its HEAD states the length of the body the GET would send.
 */
function representationHeaders(response: Response): Record<string, string | null> {
  return {
    "content-type": response.headers.get("content-type"),
    "content-encoding": response.headers.get("content-encoding"),
    etag: response.headers.get("etag"),
    "last-modified": response.headers.get("last-modified"),
    vary: response.headers.get("vary"),
    "cache-control": response.headers.get("cache-control"),
  }
}

describe("HEAD answers the GET headers without a body, for every kind of response", () => {
  const cases: Array<{ name: string; path: string; headers?: Record<string, string> }> = [
    { name: "static file, identity", path: "/app.js" },
    { name: "static file, br", path: "/app.js", headers: { "Accept-Encoding": "br" } },
    { name: "static file, gzip", path: "/app.js", headers: { "Accept-Encoding": "gzip" } },
    { name: "SSR, identity", path: "/page" },
    { name: "SSR, zstd", path: "/page", headers: { "Accept-Encoding": "zstd" } },
    { name: "SSR, br", path: "/page", headers: { "Accept-Encoding": "br" } },
    { name: "SSR, conditional match", path: "/page", headers: { "If-None-Match": "*" } },
  ]
  for (const item of cases) {
    test(`${item.name}: HEAD headers equal GET headers, no body`, async () => {
      const app = appCreate()
      const get = await app.request(`https://example.de${item.path}`, { headers: item.headers })
      const getBytes = new Uint8Array(await get.arrayBuffer()).byteLength
      const head = await app.request(`https://example.de${item.path}`, { method: "HEAD", headers: item.headers })
      expect(head.status).toBe(get.status)
      expect(representationHeaders(head)).toEqual(representationHeaders(get))
      if (get.status !== 304) expect(head.headers.get("content-length")).toBe(String(getBytes))
      expect(await head.text()).toBe("")
    })
  }

  test("a compressed HEAD reports the compressed length that GET sends", async () => {
    const app = appCreate()
    const get = await app.request("https://example.de/app.js", { headers: { "Accept-Encoding": "br" } })
    const compressed = new Uint8Array(await get.arrayBuffer())
    expect(get.headers.get("content-encoding")).toBe("br")
    expect(brotliDecompressSync(compressed).toString("utf8")).toBe(js)
    const head = await app.request("https://example.de/app.js", {
      method: "HEAD",
      headers: { "Accept-Encoding": "br" },
    })
    expect(head.headers.get("content-encoding")).toBe("br")
    expect(head.headers.get("content-length")).toBe(String(compressed.byteLength))
    expect(compressed.byteLength).toBeLessThan(js.length / 10)
  })

  test("a HEAD 304 keeps validators and has no length", async () => {
    const app = appCreate({ responseOptimize: { etag: "all" } })
    const etag = (await app.request("https://example.de/page")).headers.get("etag") ?? ""
    const head = await app.request("https://example.de/page", { method: "HEAD", headers: { "If-None-Match": etag } })
    expect(head.status).toBe(304)
    expect(head.headers.get("etag")).toBe(etag)
    expect(head.headers.get("content-length")).toBeNull()
    expect(head.headers.get("content-type")).toBeNull()
  })

  test("a route handler sees GET for HEAD, and its HEAD carries the GET headers", async () => {
    const seen: string[] = []
    const xml = "<urlset>" + "<url><loc>https://example.de/a</loc></url>".repeat(200) + "</urlset>"
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      ssrFetch: () => new Response("gone", { status: 404 }),
      routes: (routes) => {
        routes.get("/sitemap.xml", (c) => {
          seen.push(c.req.method)
          // A framework handler that strips the body of a HEAD response.
          if (c.req.method === "HEAD") return new Response(null, { headers: { "Content-Type": "application/xml" } })
          return new Response(xml, { headers: { "Content-Type": "application/xml" } })
        })
      },
    })
    const get = await app.request("https://example.de/sitemap.xml", { headers: { "Accept-Encoding": "br" } })
    const head = await app.request("https://example.de/sitemap.xml", {
      method: "HEAD",
      headers: { "Accept-Encoding": "br" },
    })
    expect(seen).toEqual(["GET", "GET"])
    expect(head.headers.get("content-type")).toBe("application/xml")
    expect(head.headers.get("content-encoding")).toBe(get.headers.get("content-encoding"))
    expect(head.headers.get("content-length")).toBe(String((await get.arrayBuffer()).byteLength))
    expect(head.headers.get("etag")).toBe(get.headers.get("etag"))
  })

  test("an event stream HEAD is cancelled, not read to its end", async () => {
    let cancelled = false
    const closed = false
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      ssrFetch: () =>
        new Response(
          new ReadableStream<Uint8Array>({
            pull(controller) {
              controller.enqueue(new TextEncoder().encode("data: 1\n\n"))
            },
            cancel() {
              cancelled = true
            },
          }),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
    })
    const head = await app.request("https://example.de/events", { method: "HEAD" })
    expect(cancelled).toBe(true)
    expect(closed).toBe(false)
    expect(head.headers.get("content-length")).toBeNull()
    expect(head.headers.get("transfer-encoding")).toBe("chunked")
    expect(head.headers.get("content-type")).toBe("text/event-stream")
  })

  test("responseOptimize false: HEAD reaches the handler unchanged and gets no bun-pages headers", async () => {
    const seen: string[] = []
    const app = appCreate({
      responseOptimize: false,
      ssrFetch: (request) => {
        seen.push(request.method)
        return request.method === "HEAD"
          ? new Response(null, { headers: pageHeaders })
          : new Response(html, { headers: pageHeaders })
      },
    })
    const head = await app.request("https://example.de/page", { method: "HEAD" })
    expect(seen).toEqual(["HEAD"])
    expect(head.headers.get("etag")).toBeNull()
    expect(head.headers.get("vary")).toBeNull()
    expect(head.headers.get("content-encoding")).toBeNull()
    expect(await head.text()).toBe("")
  })
})
