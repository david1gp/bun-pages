import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { bunPagesCreate } from "../bunPagesCreate.js"

function clientRootCreate(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "bun-pages-head-"))
  for (const [name, content] of Object.entries(files)) {
    const path = join(dir, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
  }
  return dir
}

const html = "<!doctype html><p>" + "lorem ipsum ".repeat(400) + "</p>"
const htmlBytes = new TextEncoder().encode(html).byteLength
const htmlHeaders = { "Content-Type": "text/html; charset=utf-8" }

/** A render stream that records whether it was read to the end or cancelled by the origin. */
function renderStreamCreate(text: string, headers: Record<string, string>, state: RenderState): Response {
  const bytes = new TextEncoder().encode(text)
  const half = Math.floor(bytes.byteLength / 2)
  const chunks = [bytes.subarray(0, half), bytes.subarray(half)]
  let index = 0
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        const chunk = chunks[index++]
        if (chunk === undefined) {
          state.closed = true
          return controller.close()
        }
        controller.enqueue(chunk)
      },
      cancel() {
        state.cancelled = true
      },
    }),
    { headers },
  )
}

type RenderState = { cancelled: boolean; closed: boolean }
const freshState = (): RenderState => ({ cancelled: false, closed: false })

/** A stream of several chunks that records whether the origin read it to its end or cancelled it. */
function chunkedStreamCreate(chunks: string[], state: RenderState, headers: Record<string, string>): Response {
  const encoder = new TextEncoder()
  let index = 0
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        const chunk = chunks[index++]
        if (chunk === undefined) {
          state.closed = true
          return controller.close()
        }
        controller.enqueue(encoder.encode(chunk))
      },
      cancel() {
        state.cancelled = true
      },
    }),
    { headers },
  )
}

describe("HEAD Content-Length on dynamic responses", () => {
  test("HEAD carries the GET representation length and etag, and sends no body", async () => {
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      responseOptimize: { etag: "all" },
      ssrFetch: () => new Response(html, { headers: htmlHeaders }),
    })
    const get = await app.request("https://example.de/page")
    expect(await get.text()).toBe(html)
    const head = await app.request("https://example.de/page", { method: "HEAD" })
    expect(head.status).toBe(200)
    expect(head.headers.get("Content-Length")).toBe(String(htmlBytes))
    expect(head.headers.get("ETag")).toBe(get.headers.get("ETag"))
    expect(head.headers.get("Transfer-Encoding")).toBeNull()
    expect(await head.text()).toBe("")
  })

  test("a no-store render is read to its end on HEAD (not abandoned) and gets its length", async () => {
    const state = freshState()
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      ssrFetch: () => renderStreamCreate(html, { ...htmlHeaders, "Cache-Control": "no-store" }, state),
    })
    const head = await app.request("https://example.de/page", { method: "HEAD" })
    expect(state.closed).toBe(true)
    expect(state.cancelled).toBe(false)
    expect(head.headers.get("Content-Length")).toBe(String(htmlBytes))
    expect(head.headers.get("ETag")).toBeNull()
    expect(head.headers.get("Cache-Control")).toBe("no-store")
    expect(await head.text()).toBe("")
  })

  test("an SSR body within dynamicBufferMaxBytes is read to its end and gets its length", async () => {
    const state = freshState()
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      responseOptimize: { dynamicBufferMaxBytes: htmlBytes + 1 },
      ssrFetch: () => renderStreamCreate(html, htmlHeaders, state),
    })
    const head = await app.request("https://example.de/page", { method: "HEAD" })
    expect(state.closed).toBe(true)
    expect(head.headers.get("Content-Length")).toBe(String(htmlBytes))
    expect(await head.text()).toBe("")
  })

  test("an SSR body of more than one chunk above the limit is cancelled upstream", async () => {
    const state = freshState()
    const chunks = ["a".repeat(2400), "b".repeat(2400), "c".repeat(2400)]
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      responseOptimize: { dynamicBufferMaxBytes: 64 },
      ssrFetch: () => chunkedStreamCreate(chunks, state, htmlHeaders),
    })
    const head = await app.request("https://example.de/page", { method: "HEAD" })
    expect(state.cancelled).toBe(true)
    expect(state.closed).toBe(false)
    expect(head.headers.get("Transfer-Encoding")).toBe("chunked")
    expect(head.headers.get("Content-Length")).toBeNull()
  })

  test("a HEAD conditional match gets 304 without a length", async () => {
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      responseOptimize: { etag: "all" },
      ssrFetch: () => new Response(html, { headers: htmlHeaders }),
    })
    const etag = (await app.request("https://example.de/page")).headers.get("ETag") ?? ""
    const head = await app.request("https://example.de/page", { method: "HEAD", headers: { "If-None-Match": etag } })
    expect(head.status).toBe(304)
    expect(head.headers.get("Content-Length")).toBeNull()
    expect(head.headers.get("ETag")).toBe(etag)
  })

  test("responseOptimize false: HEAD has no bun-pages ETag and no body", async () => {
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({}),
      responseOptimize: false,
      ssrFetch: () => new Response(html, { headers: htmlHeaders }),
    })
    const head = await app.request("https://example.de/page", { method: "HEAD" })
    expect(head.headers.get("ETag")).toBeNull()
    expect(await head.text()).toBe("")
  })
})

describe("HEAD Content-Length on static and fallback responses", () => {
  test("a static file HEAD carries the file size and the GET etag", async () => {
    const body = "console.log(1)\n".repeat(50)
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({ "/assets/app.js": body }),
      ssrFetch: () => new Response("gone", { status: 404 }),
    })
    const get = await app.request("/assets/app.js")
    expect(await get.text()).toBe(body)
    const head = await app.request("/assets/app.js", { method: "HEAD" })
    expect(head.status).toBe(200)
    expect(head.headers.get("Content-Length")).toBe(String(body.length))
    expect(head.headers.get("ETag")).toBe(get.headers.get("ETag"))
    expect(await head.text()).toBe("")
  })

  test("a static file HEAD with responseOptimize false still carries the file size", async () => {
    const body = "static-about"
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({ "/about.html": body }),
      responseOptimize: false,
      ssrFetch: () => new Response("gone", { status: 404 }),
    })
    const head = await app.request("/about", { method: "HEAD" })
    expect(head.headers.get("Content-Length")).toBe(String(body.length))
  })

  test("a 404.html HEAD carries its length", async () => {
    const body = "<h1>missing</h1>"
    const app = bunPagesCreate({ clientRoot: clientRootCreate({ "/404.html": body }) })
    const head = await app.request("/missing", { method: "HEAD" })
    expect(head.status).toBe(404)
    expect(head.headers.get("Content-Length")).toBe(String(body.length))
    expect(await head.text()).toBe("")
  })

  test("an spa fallback HEAD carries its length", async () => {
    const body = "<div id=app></div>"
    const app = bunPagesCreate({ clientRoot: clientRootCreate({ "/spa.html": body }), spaFallback: "/spa.html" })
    const head = await app.request("/app/deep", { method: "HEAD" })
    expect(head.status).toBe(200)
    expect(head.headers.get("Content-Length")).toBe(String(body.length))
  })
})

describe("HEAD over a real Bun.serve connection", () => {
  test("the Content-Length on the wire matches the GET body, not 0", async () => {
    const page = "<p>" + "wire ".repeat(2000) + "</p>"
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({ "/big.html": page }),
      ssrFetch: (request) =>
        new URL(request.url).pathname === "/ssr"
          ? new Response("ssr " + "x".repeat(5000), {
              headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
            })
          : new Response("gone", { status: 404 }),
    })
    const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: app.fetch })
    try {
      const base = `http://127.0.0.1:${server.port}`
      const identity = { "Accept-Encoding": "identity" }
      const ssrGetBytes = (await (await fetch(`${base}/ssr`, { headers: identity })).arrayBuffer()).byteLength
      const ssrHead = await fetch(`${base}/ssr`, { method: "HEAD", headers: identity })
      expect(ssrHead.headers.get("content-length")).toBe(String(ssrGetBytes))
      expect((await ssrHead.arrayBuffer()).byteLength).toBe(0)
      const staticHead = await fetch(`${base}/big`, { method: "HEAD", headers: identity })
      expect(staticHead.headers.get("content-length")).toBe(String(page.length))
    } finally {
      server.stop(true)
    }
  })
})
