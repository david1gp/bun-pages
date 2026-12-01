import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { brotliDecompressSync, gunzipSync, gzipSync, zstdDecompressSync } from "node:zlib"
import { bunPagesCreate } from "../bunPagesCreate.js"
import type { BunPagesConfig } from "../BunPagesConfig.js"

function clientRootCreate(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "bun-pages-compress-"))
  for (const [name, content] of Object.entries(files)) {
    const path = join(dir, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
  }
  return dir
}

const html = "<p>compress me, origin pages with some repeated markup</p>\n".repeat(3000)
const pageHeaders = { "Content-Type": "text/html; charset=utf-8" }
const ssrHtml = () => new Response(html, { headers: pageHeaders })
const noFallback = () => new Response("gone", { status: 404 })

const decoders: Record<string, (bytes: Uint8Array) => Buffer> = {
  br: (bytes) => brotliDecompressSync(bytes),
  zstd: (bytes) => zstdDecompressSync(bytes),
  gzip: (bytes) => gunzipSync(bytes),
}

function appCreate(config: Partial<BunPagesConfig> = {}, ssrFetch: BunPagesConfig["ssrFetch"] = ssrHtml) {
  return bunPagesCreate({ clientRoot: clientRootCreate({}), ssrFetch, ...config })
}

async function decodedText(response: Response, encoding: string): Promise<string> {
  const bytes = new Uint8Array(await response.arrayBuffer())
  return decoders[encoding]?.(bytes).toString("utf8") ?? ""
}

describe("negotiated compression of dynamic responses", () => {
  for (const encoding of ["br", "zstd", "gzip"]) {
    test(`${encoding} round-trips and sets Content-Length`, async () => {
      const response = await appCreate({ responseOptimize: { etag: "all" } }).request("https://example.de/page", {
        headers: { "Accept-Encoding": encoding },
      })
      expect(response.status).toBe(200)
      expect(response.headers.get("Content-Encoding")).toBe(encoding)
      const bytes = new Uint8Array(await response.clone().arrayBuffer())
      expect(response.headers.get("Content-Length")).toBe(String(bytes.byteLength))
      expect(bytes.byteLength).toBeLessThan(html.length / 5)
      expect(await decodedText(response, encoding)).toBe(html)
    })
  }

  test("on equal q-values a dynamic response prefers zstd, then br, then gzip", async () => {
    const app = appCreate()
    const all = await app.request("https://example.de/p", { headers: { "Accept-Encoding": "gzip, br, zstd" } })
    expect(all.headers.get("Content-Encoding")).toBe("zstd")
    expect(await decodedText(all, "zstd")).toBe(html)
    const noZstd = await app.request("https://example.de/p", { headers: { "Accept-Encoding": "gzip, br" } })
    expect(noZstd.headers.get("Content-Encoding")).toBe("br")
    expect(await decodedText(noZstd, "br")).toBe(html)
  })

  test("a q-value beats the dynamic tie order, and q=0 refuses", async () => {
    const app = appCreate()
    const lowZstd = await app.request("https://example.de/p", {
      headers: { "Accept-Encoding": "zstd;q=0.5, br;q=0.9" },
    })
    expect(lowZstd.headers.get("Content-Encoding")).toBe("br")
    const refusesZstd = await app.request("https://example.de/p", { headers: { "Accept-Encoding": "zstd;q=0, br" } })
    expect(refusesZstd.headers.get("Content-Encoding")).toBe("br")
  })

  test("honors q=0 and falls back to identity", async () => {
    const app = appCreate()
    const refusesBr = await app.request("https://example.de/p", { headers: { "Accept-Encoding": "br;q=0, gzip" } })
    expect(refusesBr.headers.get("Content-Encoding")).toBe("gzip")
    const none = await app.request("https://example.de/p", { headers: { "Accept-Encoding": "deflate" } })
    expect(none.headers.get("Content-Encoding")).toBeNull()
    expect(await none.text()).toBe(html)
  })

  test("a body below compressionMinBytes stays identity but still varies", async () => {
    const app = appCreate({}, () => new Response("<p>small</p>", { headers: pageHeaders }))
    const response = await app.request("https://example.de/small", { headers: { "Accept-Encoding": "br" } })
    expect(response.headers.get("Content-Encoding")).toBeNull()
    expect(response.headers.get("Vary")).toBe("Accept-Encoding")
    expect(await response.text()).toBe("<p>small</p>")
  })

  test("compressionMinBytes can lower the threshold", async () => {
    const app = appCreate(
      { responseOptimize: { compressionMinBytes: 4 } },
      () => new Response("<p>small</p>", { headers: pageHeaders }),
    )
    const response = await app.request("https://example.de/small", { headers: { "Accept-Encoding": "gzip" } })
    expect(response.headers.get("Content-Encoding")).toBe("gzip")
    expect(await decodedText(response, "gzip")).toBe("<p>small</p>")
  })

  test("an incompressible content type is never compressed and gets no Vary", async () => {
    const app = appCreate({}, () => new Response(html, { headers: { "Content-Type": "image/png" } }))
    const response = await app.request("https://example.de/img", { headers: { "Accept-Encoding": "br" } })
    expect(response.headers.get("Content-Encoding")).toBeNull()
    expect(response.headers.get("Vary")).toBeNull()
  })

  test("Vary merges Accept-Encoding into existing values without duplicates", async () => {
    const app = appCreate({}, () => new Response(html, { headers: { ...pageHeaders, Vary: "Cookie, Authorization" } }))
    const compressed = await app.request("https://example.de/v", { headers: { "Accept-Encoding": "gzip" } })
    expect(compressed.headers.get("Vary")).toBe("Cookie, Authorization, Accept-Encoding")
    const identity = await app.request("https://example.de/v")
    expect(identity.headers.get("Vary")).toBe("Cookie, Authorization, Accept-Encoding")
  })

  test("Vary is not duplicated when the app already sets Accept-Encoding", async () => {
    const app = appCreate({}, () => new Response(html, { headers: { ...pageHeaders, Vary: "accept-encoding" } }))
    const response = await app.request("https://example.de/v", { headers: { "Accept-Encoding": "gzip" } })
    expect(response.headers.get("Vary")).toBe("accept-encoding")
  })

  test("an existing Content-Encoding is never re-encoded", async () => {
    const pre = gzipSync(html)
    const app = appCreate({}, () => new Response(pre, { headers: { ...pageHeaders, "Content-Encoding": "gzip" } }))
    const response = await app.request("https://example.de/pre", { headers: { "Accept-Encoding": "br" } })
    expect(response.headers.get("Content-Encoding")).toBe("gzip")
  })

  test("streamed oversize bodies are stream-compressed, decodable, and lose Content-Length", async () => {
    const encoder = new TextEncoder()
    const chunks = Array.from({ length: 200 }, () => html.slice(0, 1000))
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
        controller.close()
      },
    })
    const app = appCreate(
      { responseOptimize: { dynamicBufferMaxBytes: 4096 } },
      () => new Response(stream, { headers: pageHeaders }),
    )
    const response = await app.request("https://example.de/stream", { headers: { "Accept-Encoding": "gzip" } })
    expect(response.headers.get("Content-Encoding")).toBe("gzip")
    expect(response.headers.get("Content-Length")).toBeNull()
    expect(await decodedText(response, "gzip")).toBe(chunks.join(""))
  })

  test("a streamed body with a declared Content-Length above the buffer limit is stream-compressed", async () => {
    const app = appCreate(
      { responseOptimize: { dynamicBufferMaxBytes: 1024 } },
      () => new Response(html, { headers: { ...pageHeaders, "Content-Length": String(html.length) } }),
    )
    const response = await app.request("https://example.de/big", { headers: { "Accept-Encoding": "br" } })
    expect(response.headers.get("Content-Encoding")).toBe("br")
    expect(response.headers.get("Content-Length")).toBeNull()
    expect(await decodedText(response, "br")).toBe(html)
  })
})

describe("compression with conditional, HEAD, Range and skip rules", () => {
  test("ETag is identical across encodings and identity", async () => {
    const app = appCreate({ responseOptimize: { etag: "all" } })
    const identity = await app.request("https://example.de/e")
    const br = await app.request("https://example.de/e", { headers: { "Accept-Encoding": "br" } })
    const gzip = await app.request("https://example.de/e", { headers: { "Accept-Encoding": "gzip" } })
    expect(br.headers.get("ETag")).toMatch(/^W\//)
    expect(br.headers.get("ETag")).toBe(identity.headers.get("ETag"))
    expect(gzip.headers.get("ETag")).toBe(identity.headers.get("ETag"))
  })

  test("an app strong ETag is weakened on a compressed body but kept as is when identity", async () => {
    const app = appCreate({}, () => new Response(html, { headers: { ...pageHeaders, ETag: '"app-v1"' } }))
    const identity = await app.request("https://example.de/strong")
    expect(identity.headers.get("ETag")).toBe('"app-v1"')
    const compressed = await app.request("https://example.de/strong", { headers: { "Accept-Encoding": "br" } })
    expect(compressed.headers.get("ETag")).toBe('W/"app-v1"')
    const notModified = await app.request("https://example.de/strong", {
      headers: { "Accept-Encoding": "br", "If-None-Match": '"app-v1"' },
    })
    expect(notModified.status).toBe(304)
  })

  test("If-None-Match still returns 304 without a body when Accept-Encoding is sent", async () => {
    const app = appCreate({ responseOptimize: { etag: "all" } })
    const etag = (await app.request("https://example.de/e")).headers.get("ETag") ?? ""
    const response = await app.request("https://example.de/e", {
      headers: { "Accept-Encoding": "br", "If-None-Match": etag },
    })
    expect(response.status).toBe(304)
    expect(response.headers.get("Content-Encoding")).toBeNull()
    expect(response.headers.get("ETag")).toBe(etag)
    expect(await response.text()).toBe("")
  })

  test("HEAD carries the GET Content-Encoding and the encoded length, and no body", async () => {
    const app = appCreate()
    const get = await app.request("https://example.de/h", { headers: { "Accept-Encoding": "br" } })
    const getBytes = new Uint8Array(await get.arrayBuffer()).byteLength
    const head = await app.request("https://example.de/h", { method: "HEAD", headers: { "Accept-Encoding": "br" } })
    expect(head.status).toBe(200)
    expect(head.headers.get("ETag")).toBe(get.headers.get("ETag"))
    expect(head.headers.get("Vary")).toBe("Accept-Encoding")
    expect(head.headers.get("Content-Encoding")).toBe("br")
    expect(head.headers.get("Content-Length")).toBe(String(getBytes))
    expect(await head.text()).toBe("")
  })

  test("HEAD without Accept-Encoding carries the identity length", async () => {
    const app = appCreate()
    const head = await app.request("https://example.de/h", { method: "HEAD" })
    expect(head.headers.get("Content-Encoding")).toBeNull()
    expect(head.headers.get("Content-Length")).toBe(String(new TextEncoder().encode(html).byteLength))
  })

  test("Range requests get identity bytes and still Vary", async () => {
    const app = appCreate()
    const response = await app.request("https://example.de/r", {
      headers: { Range: "bytes=0-3", "Accept-Encoding": "br" },
    })
    expect(response.headers.get("Content-Encoding")).toBeNull()
    expect(response.headers.get("Vary")).toBe("Accept-Encoding")
    expect(await response.text()).toBe(html)
  })

  test("Cache-Control no-transform is never compressed", async () => {
    const app = appCreate(
      {},
      () => new Response(html, { headers: { ...pageHeaders, "Cache-Control": "public, no-transform" } }),
    )
    const response = await app.request("https://example.de/nt", { headers: { "Accept-Encoding": "br" } })
    expect(response.headers.get("Content-Encoding")).toBeNull()
    expect(await response.text()).toBe(html)
  })

  test("text/event-stream is never compressed", async () => {
    const app = appCreate({}, () => new Response(html, { headers: { "Content-Type": "text/event-stream" } }))
    const response = await app.request("https://example.de/sse", { headers: { "Accept-Encoding": "br" } })
    expect(response.headers.get("Content-Encoding")).toBeNull()
  })

  test("204 and 304 bodies are never compressed", async () => {
    const app = appCreate({}, () => new Response(null, { status: 204, headers: pageHeaders }))
    const response = await app.request("https://example.de/nc", { headers: { "Accept-Encoding": "br" } })
    expect(response.status).toBe(204)
    expect(response.headers.get("Content-Encoding")).toBeNull()
  })
})

describe("compression flags", () => {
  test("compression false keeps the ETag and 304 but never encodes or adds Vary", async () => {
    const app = appCreate({ responseOptimize: { compression: false, etag: "all" } })
    const response = await app.request("https://example.de/f", { headers: { "Accept-Encoding": "br" } })
    expect(response.headers.get("Content-Encoding")).toBeNull()
    expect(response.headers.get("Vary")).toBeNull()
    const etag = response.headers.get("ETag") ?? ""
    expect(etag).toMatch(/^W\//)
    const notModified = await app.request("https://example.de/f", { headers: { "If-None-Match": etag } })
    expect(notModified.status).toBe(304)
  })

  test("etag false keeps compression working with no ETag and no 304", async () => {
    const app = appCreate({ responseOptimize: { etag: false } })
    const response = await app.request("https://example.de/f", { headers: { "Accept-Encoding": "gzip" } })
    expect(response.headers.get("ETag")).toBeNull()
    expect(response.headers.get("Content-Encoding")).toBe("gzip")
    expect(await decodedText(response, "gzip")).toBe(html)
    const conditional = await app.request("https://example.de/f", { headers: { "If-None-Match": "*" } })
    expect(conditional.status).toBe(200)
  })

  test("responseOptimize false disables ETag, 304 and compression", async () => {
    const app = appCreate({ responseOptimize: false })
    const response = await app.request("https://example.de/off", { headers: { "Accept-Encoding": "br" } })
    expect(response.headers.get("ETag")).toBeNull()
    expect(response.headers.get("Content-Encoding")).toBeNull()
    expect(response.headers.get("Vary")).toBeNull()
    expect(await response.text()).toBe(html)
  })

  test("a forged static marker from an SSR response is stripped and never served from disk", async () => {
    const app = appCreate(
      {},
      () => new Response("<p>ssr</p>", { headers: { ...pageHeaders, "X-Bun-Pages-Static": "unknown-id" } }),
    )
    const response = await app.request("https://example.de/forge", { headers: { "Accept-Encoding": "br" } })
    expect(response.headers.get("X-Bun-Pages-Static")).toBeNull()
    expect(await response.text()).toBe("<p>ssr</p>")
  })
})

describe("compression of static files", () => {
  test("a static file is compressed and never leaks the internal marker", async () => {
    const js = "console.log('static');\n".repeat(400)
    const app = bunPagesCreate({ clientRoot: clientRootCreate({ "/assets/app.js": js }), ssrFetch: noFallback })
    const response = await app.request("https://example.de/assets/app.js", { headers: { "Accept-Encoding": "gzip" } })
    expect(response.headers.get("Content-Encoding")).toBe("gzip")
    expect(response.headers.get("X-Bun-Pages-Static")).toBeNull()
    expect(response.headers.get("Vary")).toBe("Accept-Encoding")
    expect(await decodedText(response, "gzip")).toBe(js)
  })

  test("on equal q-values a static file prefers br, then zstd, then gzip", async () => {
    const js = "console.log('static order');\n".repeat(400)
    const app = bunPagesCreate({ clientRoot: clientRootCreate({ "/assets/order.js": js }), ssrFetch: noFallback })
    const all = await app.request("https://example.de/assets/order.js", {
      headers: { "Accept-Encoding": "gzip, zstd, br" },
    })
    expect(all.headers.get("Content-Encoding")).toBe("br")
    const noBr = await app.request("https://example.de/assets/order.js", {
      headers: { "Accept-Encoding": "gzip, zstd" },
    })
    expect(noBr.headers.get("Content-Encoding")).toBe("zstd")
    expect(await decodedText(noBr, "zstd")).toBe(js)
  })

  test("the ETag of a static file is the same for identity and every encoding", async () => {
    const js = "console.log('etag');\n".repeat(400)
    const app = bunPagesCreate({ clientRoot: clientRootCreate({ "/assets/etag.js": js }), ssrFetch: noFallback })
    const identity = await app.request("https://example.de/assets/etag.js")
    const etag = identity.headers.get("ETag")
    for (const encoding of ["br", "zstd", "gzip"]) {
      const response = await app.request("https://example.de/assets/etag.js", {
        headers: { "Accept-Encoding": encoding },
      })
      expect(response.headers.get("ETag")).toBe(etag)
      expect(await decodedText(response, encoding)).toBe(js)
    }
  })

  test("a static file with If-None-Match gets 304 even when the client accepts encodings", async () => {
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({ "/assets/nm.js": "x".repeat(2000) }),
      ssrFetch: noFallback,
    })
    const etag = (await app.request("https://example.de/assets/nm.js")).headers.get("ETag") ?? ""
    const response = await app.request("https://example.de/assets/nm.js", {
      headers: { "Accept-Encoding": "br", "If-None-Match": etag },
    })
    expect(response.status).toBe(304)
    expect(response.headers.get("Content-Encoding")).toBeNull()
  })

  test("a file below compressionMinBytes is served identity with Vary", async () => {
    const app = bunPagesCreate({ clientRoot: clientRootCreate({ "/assets/tiny.js": "a()" }), ssrFetch: noFallback })
    const response = await app.request("https://example.de/assets/tiny.js", { headers: { "Accept-Encoding": "br" } })
    expect(response.headers.get("Content-Encoding")).toBeNull()
    expect(response.headers.get("Vary")).toBe("Accept-Encoding")
    expect(await response.text()).toBe("a()")
  })

  test("compression false serves static files identity with no Vary", async () => {
    const app = bunPagesCreate({
      clientRoot: clientRootCreate({ "/assets/c.js": "b()".repeat(2000) }),
      responseOptimize: { compression: false },
      ssrFetch: noFallback,
    })
    const response = await app.request("https://example.de/assets/c.js", { headers: { "Accept-Encoding": "br" } })
    expect(response.headers.get("Content-Encoding")).toBeNull()
    expect(response.headers.get("Vary")).toBeNull()
    expect(response.headers.get("ETag")).toMatch(/^W\//)
  })
})
