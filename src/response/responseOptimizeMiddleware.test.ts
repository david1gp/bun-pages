import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { bunPagesCreate } from "../bunPagesCreate.js"

function clientRootCreate(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "bun-pages-optimize-"))
  for (const [name, content] of Object.entries(files)) {
    const path = join(dir, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
  }
  return dir
}

const pageHeaders = { "Content-Type": "text/html; charset=utf-8" }
const noFallback = () => new Response("gone", { status: 404 })

describe("static validators", () => {
  test("static files get a weak etag and Last-Modified, HEAD included", async () => {
    const clientRoot = clientRootCreate({ "/assets/app.js": "console.log(1)" })
    utimesSync(join(clientRoot, "assets/app.js"), new Date("2020-01-01T00:00:00Z"), new Date("2020-01-01T00:00:00Z"))
    const app = bunPagesCreate({ clientRoot, ssrFetch: noFallback })
    const get = await app.request("/assets/app.js")
    expect(get.status).toBe(200)
    expect(get.headers.get("ETag")).toMatch(/^W\/"[0-9a-f]+-[0-9a-f]+"$/)
    expect(get.headers.get("Last-Modified")).toBe("Wed, 01 Jan 2020 00:00:00 GMT")
    const head = await app.request("/assets/app.js", { method: "HEAD" })
    expect(head.headers.get("ETag")).toBe(get.headers.get("ETag"))
    expect(await head.text()).toBe("")
  })

  test("static 304 on matching If-None-Match and 200 on a different one", async () => {
    const app = bunPagesCreate({ clientRoot: clientRootCreate({ "/about.html": "about" }), ssrFetch: noFallback })
    const etag = (await app.request("/about")).headers.get("ETag")
    expect(etag).not.toBeNull()
    const notModified = await app.request("/about", { headers: { "If-None-Match": etag ?? "" } })
    expect(notModified.status).toBe(304)
    expect(notModified.headers.get("ETag")).toBe(etag)
    expect(notModified.headers.get("Content-Type")).toBeNull()
    expect(await notModified.text()).toBe("")
    const changed = await app.request("/about", { headers: { "If-None-Match": 'W/"other"' } })
    expect(changed.status).toBe(200)
    expect(await changed.text()).toBe("about")
  })

  test("static If-Modified-Since is honored without If-None-Match", async () => {
    const clientRoot = clientRootCreate({ "/about.html": "about" })
    utimesSync(join(clientRoot, "about.html"), new Date("2020-01-01T00:00:00Z"), new Date("2020-01-01T00:00:00Z"))
    const app = bunPagesCreate({ clientRoot, ssrFetch: noFallback })
    const newer = await app.request("/about", { headers: { "If-Modified-Since": "Fri, 01 Jan 2021 00:00:00 GMT" } })
    expect(newer.status).toBe(304)
    const older = await app.request("/about", { headers: { "If-Modified-Since": "Wed, 01 Jan 2014 00:00:00 GMT" } })
    expect(older.status).toBe(200)
  })

  test("Range evaluates conditional validators before serving the file", async () => {
    const clientRoot = clientRootCreate({ "/about.html": "about this page" })
    utimesSync(join(clientRoot, "about.html"), new Date("2020-01-01T00:00:00Z"), new Date("2020-01-01T00:00:00Z"))
    const app = bunPagesCreate({ clientRoot, ssrFetch: noFallback })
    const server = Bun.serve({ port: 0, fetch: app.fetch })
    try {
      const url = `http://127.0.0.1:${server.port}/about`
      const full = await fetch(url)
      const etag = full.headers.get("ETag") ?? ""
      const modified = full.headers.get("Last-Modified") ?? ""
      expect(etag).toMatch(/^W\//)
      expect(modified).toBe("Wed, 01 Jan 2020 00:00:00 GMT")
      expect(await full.text()).toBe("about this page")
      const range = { Range: "bytes=0-3" }
      for (const headers of [range, { ...range, "If-None-Match": '"different"' }, { ...range, "If-Range": modified }]) {
        const partial = await fetch(url, { headers })
        expect(partial.status).toBe(206)
        expect(partial.headers.get("Content-Range")).toBe("bytes 0-3/15")
        expect(await partial.text()).toBe("abou")
      }
      const weakIfRange = await fetch(url, { headers: { ...range, "If-Range": etag } })
      expect(weakIfRange.status).toBe(200)
      expect(await weakIfRange.text()).toBe("about this page")
      const notModified = await fetch(url, { headers: { ...range, "If-None-Match": etag } })
      expect(notModified.status).toBe(304)
      expect(notModified.headers.get("Content-Range")).toBeNull()
      expect(notModified.headers.get("Content-Length")).toBeNull()
      expect(await notModified.text()).toBe("")
      const head = await fetch(url, { method: "HEAD", headers: { ...range, "If-None-Match": etag } })
      expect(head.status).toBe(304)
      expect(await head.text()).toBe("")
      expect(
        (await fetch(url, { headers: { ...range, "If-Modified-Since": "Fri, 01 Jan 2021 00:00:00 GMT" } })).status,
      ).toBe(304)
    } finally {
      await server.stop(true)
    }
  })

  test("the spa fallback and 404.html get validators and 304", async () => {
    const spa = bunPagesCreate({ clientRoot: clientRootCreate({ "/spa.html": "spa-shell" }), spaFallback: "/spa.html" })
    const deep = await spa.request("/app/deep")
    expect(deep.status).toBe(200)
    expect(deep.headers.get("ETag")).toMatch(/^W\//)
    const deepNotModified = await spa.request("/app/deep", {
      headers: { "If-None-Match": deep.headers.get("ETag") ?? "" },
    })
    expect(deepNotModified.status).toBe(304)
    const app404 = bunPagesCreate({ clientRoot: clientRootCreate({ "/404.html": "missing" }) })
    const missing = await app404.request("/missing")
    expect(missing.status).toBe(404)
    expect(missing.headers.get("ETag")).toMatch(/^W\//)
    expect((await app404.request("/missing", { headers: { "If-None-Match": "*" } })).status).toBe(404)
  })

  test("responseOptimize false gives no validators and no 304", async () => {
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({ "/about.html": "about" }),
      responseOptimize: false,
      ssrFetch: noFallback,
    })
    const get = await app.request("/about")
    expect(get.headers.get("ETag")).toBeNull()
    expect(get.headers.get("Last-Modified")).toBeNull()
    expect(await get.text()).toBe("about")
    const conditional = await app.request("/about", { headers: { "If-None-Match": "*" } })
    expect(conditional.status).toBe(200)
    expect(await conditional.text()).toBe("about")
    const dynamic = bunPagesCreate({ clientRoot: clientRootCreate({}), responseOptimize: false, ssrFetch: ssrPage })
    const ssr = await dynamic.request("/page")
    expect(ssr.headers.get("ETag")).toBeNull()
    expect(await ssr.text()).toBe("<p>page</p>")
  })

  test("etag: false keeps 304 handling off but still sends nothing", async () => {
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({ "/about.html": "about" }),
      responseOptimize: { etag: false },
      ssrFetch: noFallback,
    })
    expect((await app.request("/about")).headers.get("ETag")).toBeNull()
    expect((await app.request("/about", { headers: { "If-None-Match": "*" } })).status).toBe(200)
  })
})

const ssrPage = () => new Response("<p>page</p>", { headers: pageHeaders })

describe("dynamic responses", () => {
  test("SSR 200 gets a weak etag and 304 on a match with etag all", async () => {
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      responseOptimize: { etag: "all" },
      ssrFetch: ssrPage,
    })
    const first = await app.request("https://example.de/page")
    const etag = first.headers.get("ETag")
    expect(etag).toMatch(/^W\/"[0-9a-f]+"$/)
    expect(await first.text()).toBe("<p>page</p>")
    const second = await app.request("https://example.de/page", { headers: { "If-None-Match": etag ?? "" } })
    expect(second.status).toBe(304)
    expect(second.headers.get("ETag")).toBe(etag)
    expect(await second.text()).toBe("")
  })

  test("SSR non-matching If-None-Match returns the full body", async () => {
    const app = bunPagesCreate({ clientRoot: clientRootCreate({}), ssrFetch: ssrPage })
    const response = await app.request("https://example.de/page", { headers: { "If-None-Match": 'W/"nope"' } })
    expect(response.status).toBe(200)
    expect(await response.text()).toBe("<p>page</p>")
  })

  test("HEAD gets the etag without a body and POST is skipped", async () => {
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      responseOptimize: { etag: "all" },
      ssrFetch: ssrPage,
    })
    const head = await app.request("https://example.de/page", { method: "HEAD" })
    expect(head.headers.get("ETag")).toMatch(/^W\//)
    expect(await head.text()).toBe("")
    const post = await app.request("https://example.de/page", { method: "POST", headers: { "If-None-Match": "*" } })
    expect(post.status).toBe(200)
    expect(post.headers.get("ETag")).toBeNull()
    expect(await post.text()).toBe("<p>page</p>")
  })

  test("Range requests are skipped", async () => {
    const app = bunPagesCreate({ clientRoot: clientRootCreate({}), ssrFetch: ssrPage })
    const response = await app.request("https://example.de/page", {
      headers: { Range: "bytes=0-3", "If-None-Match": "*" },
    })
    expect(response.status).toBe(200)
    expect(response.headers.get("ETag")).toBeNull()
  })

  test("no-store responses get no etag and no 304", async () => {
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      ssrFetch: () => new Response("private", { headers: { ...pageHeaders, "Cache-Control": "private, no-store" } }),
    })
    const response = await app.request("https://example.de/page", { headers: { "If-None-Match": "*" } })
    expect(response.status).toBe(200)
    expect(response.headers.get("ETag")).toBeNull()
    expect(await response.text()).toBe("private")
  })

  test("non-200 responses are left alone", async () => {
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      ssrFetch: () => new Response("teapot", { status: 418, headers: pageHeaders }),
    })
    const response = await app.request("https://example.de/page", { headers: { "If-None-Match": "*" } })
    expect(response.status).toBe(418)
    expect(response.headers.get("ETag")).toBeNull()
  })

  test("an existing etag is preserved", async () => {
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      ssrFetch: () => new Response("page", { headers: { ...pageHeaders, ETag: '"app-v1"' } }),
    })
    const response = await app.request("https://example.de/page")
    expect(response.headers.get("ETag")).toBe('"app-v1"')
    const notModified = await app.request("https://example.de/page", { headers: { "If-None-Match": '"app-v1"' } })
    expect(notModified.status).toBe(304)
    expect(notModified.headers.get("ETag")).toBe('"app-v1"')
  })

  test("oversize dynamic bodies stream through without an etag", async () => {
    const big = "x".repeat(4096)
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      responseOptimize: { etag: "all", dynamicBufferMaxBytes: 1024 },
      ssrFetch: () => new Response(big, { headers: pageHeaders }),
    })
    const response = await app.request("https://example.de/big", { headers: { "If-None-Match": "*" } })
    expect(response.status).toBe(200)
    expect(response.headers.get("ETag")).toBeNull()
    expect(await response.text()).toBe(big)
  })

  test("default etag mode gives an SSR 200 no ETag, and an app ETag still gets 304", async () => {
    const app = bunPagesCreate({ clientRoot: clientRootCreate({}), ssrFetch: ssrPage })
    const first = await app.request("https://example.de/page")
    expect(first.headers.get("ETag")).toBeNull()
    expect(await first.text()).toBe("<p>page</p>")
    const appTagged = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      ssrFetch: () => new Response("page", { headers: { ...pageHeaders, ETag: '"release-42"' } }),
    })
    const tagged = await appTagged.request("https://example.de/page", { headers: { "If-None-Match": '"release-42"' } })
    expect(tagged.status).toBe(304)
    expect(tagged.headers.get("ETag")).toBe('"release-42"')
    expect(await tagged.text()).toBe("")
  })

  test("etag true and etag static behave the same as the default", async () => {
    for (const etag of [undefined, true, "static"] as const) {
      const app = bunPagesCreate({
        clientRoot: clientRootCreate({ "/about.html": "about" }),
        responseOptimize: etag === undefined ? {} : { etag },
        ssrFetch: noFallback,
      })
      const about = await app.request("/about")
      const aboutEtag = about.headers.get("ETag")
      expect(aboutEtag).toMatch(/^W\/"[0-9a-f]+-[0-9a-f]+"$/)
      expect((await app.request("/about", { headers: { "If-None-Match": aboutEtag ?? "" } })).status).toBe(304)
      const ssr = bunPagesCreate({
        clientRoot: clientRootCreate({}),
        responseOptimize: etag === undefined ? {} : { etag },
        ssrFetch: ssrPage,
      })
      expect((await ssr.request("https://example.de/page")).headers.get("ETag")).toBeNull()
    }
  })

  test("etag all buffers the SSR body and sends a body-hash ETag that matches on revalidation", async () => {
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      responseOptimize: { etag: "all" },
      ssrFetch: ssrPage,
    })
    const first = await app.request("https://example.de/page")
    const etag = first.headers.get("ETag")
    expect(etag).toMatch(/^W\/"[0-9a-f]+"$/)
    const second = await app.request("https://example.de/page", { headers: { "If-None-Match": etag ?? "" } })
    expect(second.status).toBe(304)
  })

  test("304 keeps Set-Cookie and X-Robots-Tag", async () => {
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      canonicalHost: "example.de",
      responseOptimize: { etag: "all" },
      ssrFetch: () =>
        new Response("page", {
          headers: [
            ["Content-Type", "text/html"],
            ["Set-Cookie", "a=1; Path=/"],
            ["Set-Cookie", "b=2; Path=/"],
          ],
        }),
    })
    const first = await app.request("https://preview.example.de/page")
    const etag = first.headers.get("ETag")
    const response = await app.request("https://preview.example.de/page", { headers: { "If-None-Match": etag ?? "" } })
    expect(response.status).toBe(304)
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex")
    expect(response.headers.getSetCookie()).toEqual(["a=1; Path=/", "b=2; Path=/"])
  })
})
