import { describe, expect, test } from "bun:test"
import { mkdtempSync } from "node:fs"
import http from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Readable, type Transform } from "node:stream"
import { brotliDecompressSync, createBrotliDecompress, createGunzip, createZstdDecompress, gunzipSync } from "node:zlib"
import { bunPagesCreate } from "../bunPagesCreate.js"
import type { BunPagesConfig } from "../BunPagesConfig.js"

const encoder = new TextEncoder()
const head = `<!doctype html><html><body>${"<p>shell shell shell shell shell</p>".repeat(100)}`
const tail = `${"<p>rest of the page after the slow data</p>".repeat(50)}</body></html>`
const slowDelayMs = 300
const pageHeaders = { "Content-Type": "text/html; charset=utf-8" }
const noStoreHeaders = { ...pageHeaders, "Cache-Control": "private, no-store" }

function clientRootCreate(): string {
  return mkdtempSync(join(tmpdir(), "bun-pages-flush-"))
}

function appCreate(config: Partial<BunPagesConfig>, ssrFetch: BunPagesConfig["ssrFetch"]) {
  return bunPagesCreate({ clientRoot: clientRootCreate(), ssrFetch, ...config })
}

/** An SSR body: the shell at once, then the rest after `delayMs` (streamed rendering, as with a data-dependent page). */
function ssrStreamResponse(headers: Record<string, string>, delayMs = slowDelayMs): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(encoder.encode(head))
        await new Promise((resolve) => setTimeout(resolve, delayMs))
        controller.enqueue(encoder.encode(tail))
        controller.close()
      },
    }),
    { headers },
  )
}

const decoderCreate: Record<string, () => Transform> = {
  br: () => createBrotliDecompress(),
  zstd: () => createZstdDecompress(),
  gzip: () => createGunzip(),
}

/** Decodes a streamed body as it arrives and reports when the first decoded text is available. */
function decodeStreamed(body: ReadableStream<Uint8Array>, encoding: string, startedAt: number) {
  return new Promise<{ firstDecodedMs: number; text: string }>((resolve, reject) => {
    const decoder = decoderCreate[encoding]?.()
    if (decoder === undefined) return reject(new Error(`no decoder for ${encoding}`))
    let firstDecodedMs = -1
    const parts: Buffer[] = []
    decoder.on("data", (chunk: Buffer) => {
      if (firstDecodedMs < 0) firstDecodedMs = performance.now() - startedAt
      parts.push(chunk)
    })
    decoder.on("end", () => resolve({ firstDecodedMs, text: Buffer.concat(parts).toString("utf8") }))
    decoder.on("error", reject)
    Readable.fromWeb(body as never).pipe(decoder)
  })
}

describe("streamed dynamic bodies are compressed without waiting for the end", () => {
  for (const encoding of ["br", "zstd", "gzip"]) {
    test(`no-store SSR ${encoding}: first decoded bytes arrive well before the rest of the body`, async () => {
      const app = appCreate({}, () => ssrStreamResponse(noStoreHeaders))
      const startedAt = performance.now()
      const response = await app.request("https://example.de/stream", { headers: { "Accept-Encoding": encoding } })
      expect(response.status).toBe(200)
      expect(response.headers.get("Content-Encoding")).toBe(encoding)
      expect(response.headers.get("Content-Length")).toBeNull()
      expect(response.headers.get("ETag")).toBeNull()
      const { firstDecodedMs, text } = await decodeStreamed(
        response.body as ReadableStream<Uint8Array>,
        encoding,
        startedAt,
      )
      expect(firstDecodedMs).toBeGreaterThan(0)
      expect(firstDecodedMs).toBeLessThan(slowDelayMs / 2)
      expect(text).toBe(head + tail)
    })
  }

  test("no-store SSR over a real socket: first decodable bytes before the rest, for br, zstd and gzip", async () => {
    const app = appCreate({}, () => ssrStreamResponse(noStoreHeaders))
    const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: app.fetch })
    const port = server.port ?? 0
    try {
      for (const encoding of ["br", "zstd", "gzip"]) {
        const { firstDecodedMs, text } = await socketGetDecoded(port, encoding)
        expect(firstDecodedMs).toBeLessThan(slowDelayMs / 2)
        expect(text).toBe(head + tail)
      }
    } finally {
      server.stop(true)
    }
  })

  test("a streamed body with many chunks and a slow reader decodes completely (backpressure)", async () => {
    const chunk = "<p>backpressure chunk, repeated to fill four kilobytes of body text, plus padding</p>".repeat(40)
    const count = 256
    const app = appCreate({}, () => {
      let index = 0
      return new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            if (index >= count) return controller.close()
            index += 1
            controller.enqueue(encoder.encode(chunk))
          },
        }),
        { headers: { ...noStoreHeaders } },
      )
    })
    const response = await app.request("https://example.de/many", { headers: { "Accept-Encoding": "br" } })
    const reader = (response.body as ReadableStream<Uint8Array>).getReader()
    const parts: Uint8Array[] = []
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value)
      await new Promise((resolve) => setTimeout(resolve, 1))
    }
    const bytes = Buffer.concat(parts)
    expect(brotliDecompressSync(bytes).toString("utf8")).toBe(chunk.repeat(count))
  })

  test("a small no-store body below compressionMinBytes stays identity", async () => {
    const app = appCreate({}, () => new Response("<p>tiny</p>", { headers: noStoreHeaders }))
    const response = await app.request("https://example.de/tiny", { headers: { "Accept-Encoding": "br" } })
    expect(response.headers.get("Content-Encoding")).toBeNull()
    expect(response.headers.get("Vary")).toBe("Accept-Encoding")
    expect(await response.text()).toBe("<p>tiny</p>")
  })

  test("a streamed body that ends below compressionMinBytes stays identity", async () => {
    const app = appCreate({}, () => {
      const parts = ["<p>a</p>", "<p>b</p>"]
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            for (const part of parts) controller.enqueue(encoder.encode(part))
            controller.close()
          },
        }),
        { headers: noStoreHeaders },
      )
    })
    const response = await app.request("https://example.de/short", { headers: { "Accept-Encoding": "gzip" } })
    expect(response.headers.get("Content-Encoding")).toBeNull()
    expect(await response.text()).toBe("<p>a</p><p>b</p>")
  })

  test("etag all: cacheable SSR keeps the ETag, the buffered path and a Content-Length", async () => {
    const app = appCreate({ responseOptimize: { etag: "all" } }, () => ssrStreamResponse(pageHeaders, 0))
    const response = await app.request("https://example.de/cacheable", { headers: { "Accept-Encoding": "br" } })
    expect(response.headers.get("ETag")).toMatch(/^W\/"[0-9a-f]+"$/)
    expect(response.headers.get("Content-Encoding")).toBe("br")
    const bytes = new Uint8Array(await response.clone().arrayBuffer())
    expect(response.headers.get("Content-Length")).toBe(String(bytes.byteLength))
    expect(brotliDecompressSync(bytes).toString("utf8")).toBe(head + tail)
    const notModified = await app.request("https://example.de/cacheable", {
      headers: { "If-None-Match": response.headers.get("ETag") ?? "", "Accept-Encoding": "br" },
    })
    expect(notModified.status).toBe(304)
  })

  test("a cacheable SSR body with a declared Content-Length keeps the buffered gzip path", async () => {
    const body = head + tail
    const app = appCreate(
      {},
      () => new Response(body, { headers: { ...pageHeaders, "Content-Length": String(body.length) } }),
    )
    const response = await app.request("https://example.de/declared", { headers: { "Accept-Encoding": "gzip" } })
    expect(response.headers.get("Content-Encoding")).toBe("gzip")
    expect(gunzipSync(new Uint8Array(await response.arrayBuffer())).toString("utf8")).toBe(body)
  })

  test("default etag: a streamed cacheable SSR body gets no ETag and still streams and compresses", async () => {
    const app = appCreate({}, () => ssrStreamResponse(pageHeaders))
    const startedAt = performance.now()
    const response = await app.request("https://example.de/default", { headers: { "Accept-Encoding": "br" } })
    expect(response.headers.get("ETag")).toBeNull()
    expect(response.headers.get("Content-Encoding")).toBe("br")
    expect(response.headers.get("Content-Length")).toBeNull()
    const { firstDecodedMs, text } = await decodeStreamed(response.body as ReadableStream<Uint8Array>, "br", startedAt)
    expect(firstDecodedMs).toBeLessThan(slowDelayMs / 2)
    expect(text).toBe(head + tail)
  })

  test("etag all: the SSR body is buffered before the response is returned, then hashed", async () => {
    const app = appCreate({ responseOptimize: { etag: "all" } }, () => ssrStreamResponse(pageHeaders))
    const startedAt = performance.now()
    const response = await app.request("https://example.de/buffered", { headers: { "Accept-Encoding": "br" } })
    expect(performance.now() - startedAt).toBeGreaterThanOrEqual(slowDelayMs * 0.8)
    expect(response.headers.get("ETag")).toMatch(/^W\/"[0-9a-f]+"$/)
  })

  test("default etag: the response is returned before the streamed body finishes", async () => {
    const app = appCreate({}, () => ssrStreamResponse(pageHeaders))
    const startedAt = performance.now()
    const response = await app.request("https://example.de/unbuffered", { headers: { "Accept-Encoding": "br" } })
    expect(performance.now() - startedAt).toBeLessThan(slowDelayMs / 2)
    await response.arrayBuffer()
  })

  test("etag false with a streamed no-store body still streams and compresses", async () => {
    const app = appCreate({ responseOptimize: { etag: false } }, () => ssrStreamResponse(pageHeaders))
    const startedAt = performance.now()
    const response = await app.request("https://example.de/noetag", { headers: { "Accept-Encoding": "zstd" } })
    expect(response.headers.get("Content-Encoding")).toBe("zstd")
    const { firstDecodedMs, text } = await decodeStreamed(
      response.body as ReadableStream<Uint8Array>,
      "zstd",
      startedAt,
    )
    expect(firstDecodedMs).toBeLessThan(slowDelayMs / 2)
    expect(text).toBe(head + tail)
  })
})

/** GET over a real socket with node:http (no transparent decoding), decoding the body as it arrives. */
function socketGetDecoded(port: number, encoding: string): Promise<{ firstDecodedMs: number; text: string }> {
  return new Promise((resolve, reject) => {
    const startedAt = performance.now()
    const request = http.get(
      { host: "127.0.0.1", port, path: "/", headers: { "Accept-Encoding": encoding }, agent: false },
      (res) => {
        const decoder = decoderCreate[encoding]?.()
        if (decoder === undefined) return reject(new Error(`no decoder for ${encoding}`))
        let firstDecodedMs = -1
        const parts: Buffer[] = []
        decoder.on("data", (chunk: Buffer) => {
          if (firstDecodedMs < 0) firstDecodedMs = performance.now() - startedAt
          parts.push(chunk)
        })
        decoder.on("end", () => resolve({ firstDecodedMs, text: Buffer.concat(parts).toString("utf8") }))
        decoder.on("error", reject)
        res.pipe(decoder)
      },
    )
    request.on("error", reject)
  })
}

describe("client disconnect on a streamed compressed body", () => {
  test("cancelling the compressed output cancels the upstream body", async () => {
    let cancelled = false
    const app = appCreate({}, () => {
      let index = 0
      return new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            index += 1
            controller.enqueue(encoder.encode(`<p>chunk ${index}</p>`.repeat(100)))
          },
          cancel() {
            cancelled = true
          },
        }),
        { headers: noStoreHeaders },
      )
    })
    const response = await app.request("https://example.de/abort", { headers: { "Accept-Encoding": "br" } })
    const reader = (response.body as ReadableStream<Uint8Array>).getReader()
    await reader.read()
    await reader.cancel()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(cancelled).toBe(true)
  })
})
