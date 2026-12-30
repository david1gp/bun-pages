import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import type { BunPagesConfig } from "../BunPagesConfig.js"
import { bunPagesCreate } from "../bunPagesCreate.js"

const revalidate = "public, max-age=0, must-revalidate"
const custom = "public, max-age=60, stale-while-revalidate=600"

function appCreate(config: Omit<BunPagesConfig, "clientRoot"> = {}) {
  const clientRoot = mkdtempSync(join(tmpdir(), "bun-pages-html-cache-"))
  const files = {
    "/index.html": "home",
    "/about.html": "about",
    "/docs/index.html": "docs",
    "/app.js": "console.log(1)",
    "/404.html": "missing",
  }
  for (const [name, content] of Object.entries(files)) {
    const path = join(clientRoot, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
  }
  return bunPagesCreate({ clientRoot, ...config })
}

async function cacheControlOf(app: ReturnType<typeof appCreate>, path: string, init?: RequestInit) {
  return (await app.request(path, init)).headers.get("Cache-Control")
}

describe("static HTML Cache-Control", () => {
  test("static HTML, clean URLs included, must be revalidated by default", async () => {
    const app = appCreate()
    for (const path of ["/", "/about", "/docs/"]) expect(await cacheControlOf(app, path)).toBe(revalidate)
  })

  test("a custom string replaces the default", async () => {
    const app = appCreate({ htmlCacheControl: custom })
    expect(await cacheControlOf(app, "/about")).toBe(custom)
  })

  test("false adds no Cache-Control to pages or the 404 page", async () => {
    const app = appCreate({ htmlCacheControl: false })
    expect(await cacheControlOf(app, "/about")).toBeNull()
    expect(await cacheControlOf(app, "/missing")).toBeNull()
  })

  test("GET, HEAD and 304 send the same value", async () => {
    for (const responseOptimize of [undefined, false] as const) {
      const app = appCreate({ htmlCacheControl: custom, responseOptimize })
      expect(await cacheControlOf(app, "/about", { method: "HEAD" })).toBe(custom)
    }
    const app = appCreate({ htmlCacheControl: custom })
    const etag = (await app.request("/about")).headers.get("ETag") ?? ""
    for (const method of ["GET", "HEAD"]) {
      const notModified = await app.request("/about", { method, headers: { "If-None-Match": etag } })
      expect(notModified.status).toBe(304)
      expect(notModified.headers.get("Cache-Control")).toBe(custom)
    }
  })

  test.each(["static", "all"] as const)("a header rule wins when rules apply to %s responses", async (applyTo) => {
    const app = appCreate({
      htmlCacheControl: custom,
      headerRulesApplyTo: applyTo,
      headerRules: [{ path: "/about", headers: { "cache-control": "no-cache" } }],
    })
    expect(await cacheControlOf(app, "/about")).toBe("no-cache")
    expect(await cacheControlOf(app, "/")).toBe(custom)
  })

  test("files that are not HTML get nothing", async () => {
    expect(await cacheControlOf(appCreate({ htmlCacheControl: custom }), "/app.js")).toBeNull()
  })

  test("SSR HTML, SSR 404 and project routes are not touched", async () => {
    const app = appCreate({
      htmlCacheControl: custom,
      preserveSsrNotFound: true,
      routes: (routes) => {
        routes.get("/route", (c) => c.html("route"))
      },
      ssrFetch: (request) =>
        new Response("ssr", {
          status: new URL(request.url).pathname === "/gone" ? 404 : 200,
          headers: { "Content-Type": "text/html" },
        }),
    })
    for (const path of ["/page", "/gone", "/route"]) expect(await cacheControlOf(app, path)).toBeNull()
  })

  test("static rewrites and the SPA fallback are static HTML too", async () => {
    const rewritten = appCreate({
      htmlCacheControl: custom,
      redirectRules: [{ from: "/app/*", to: "/about", status: 200 }],
    })
    expect(await cacheControlOf(rewritten, "/app/x")).toBe(custom)
    const clientRoot = mkdtempSync(join(tmpdir(), "bun-pages-html-cache-spa-"))
    writeFileSync(join(clientRoot, "spa.html"), "spa")
    const spa = bunPagesCreate({ clientRoot, spaFallback: "/spa.html", htmlCacheControl: custom })
    expect(await cacheControlOf(spa, "/deep/link")).toBe(custom)
  })

  test("the static 404 page is always revalidated, never given the custom string", async () => {
    const app = appCreate({ htmlCacheControl: custom })
    const response = await app.request("/missing")
    expect(response.status).toBe(404)
    expect(response.headers.get("Cache-Control")).toBe(revalidate)
    const ruled = appCreate({
      htmlCacheControl: custom,
      headerRules: [{ path: "/*", headers: { "Cache-Control": "no-store" } }],
    })
    expect(await cacheControlOf(ruled, "/missing")).toBe("no-store")
  })
})
