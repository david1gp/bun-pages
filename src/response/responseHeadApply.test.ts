import { describe, expect, test } from "bun:test"
import { responseHeadApply } from "./responseHeadApply.js"

type StreamState = { cancelled: boolean; closed: boolean }

function bodyCreate(chunks: string[], state: StreamState, headers: Record<string, string> = {}): Response {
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
    { headers: { "Content-Type": "text/html", ...headers } },
  )
}

const fresh = (): StreamState => ({ cancelled: false, closed: false })

describe("responseHeadApply", () => {
  test("reads the whole body under the limit: upstream is not cancelled, length and etag are set, no body", async () => {
    const state = fresh()
    const applied = await responseHeadApply(bodyCreate(["hello ", "world"], state), 100, true)
    expect(state.closed).toBe(true)
    expect(state.cancelled).toBe(false)
    expect(applied.status).toBe(200)
    expect(applied.headers.get("Content-Length")).toBe("11")
    expect(applied.headers.get("ETag")).toMatch(/^W\/"[0-9a-f]+"$/)
    expect(applied.headers.get("Content-Type")).toBe("text/html")
    expect(applied.body).toBeNull()
  })

  test("the length is set without an etag when none is wanted", async () => {
    const applied = await responseHeadApply(bodyCreate(["abc"], fresh()), 100, false)
    expect(applied.headers.get("Content-Length")).toBe("3")
    expect(applied.headers.get("ETag")).toBeNull()
  })

  test("a body above the limit is cancelled upstream, sent chunked and has no length", async () => {
    const state = fresh()
    const applied = await responseHeadApply(bodyCreate(["aaaa", "bbbb", "cccc"], state), 2, true)
    expect(state.cancelled).toBe(true)
    expect(applied.headers.get("Content-Length")).toBeNull()
    expect(applied.headers.get("Transfer-Encoding")).toBe("chunked")
    expect(applied.headers.get("ETag")).toBeNull()
    expect(applied.body).toBeNull()
  })

  test("a declared length above the limit is kept and the body is drained, not cancelled", async () => {
    const state = fresh()
    const applied = await responseHeadApply(bodyCreate(["hello ", "world"], state, { "Content-Length": "11" }), 5, true)
    expect(state.closed).toBe(true)
    expect(state.cancelled).toBe(false)
    expect(applied.headers.get("Content-Length")).toBe("11")
    expect(applied.headers.get("ETag")).toBeNull()
    expect(applied.body).toBeNull()
  })

  test("an event stream is cancelled and never read to its end", async () => {
    const state = fresh()
    const applied = await responseHeadApply(
      bodyCreate(["data: 1\n\n"], state, { "Content-Type": "text/event-stream" }),
      100,
      true,
    )
    expect(state.cancelled).toBe(true)
    expect(applied.headers.get("Content-Length")).toBeNull()
    expect(applied.headers.get("Transfer-Encoding")).toBe("chunked")
    expect(applied.body).toBeNull()
  })

  test("a null body gets length 0, and an etag of the empty body when wanted", async () => {
    const applied = await responseHeadApply(new Response(null, { status: 404 }), 100, true)
    expect(applied.headers.get("Content-Length")).toBe("0")
    expect(applied.headers.get("ETag")).toMatch(/^W\//)
  })

  test("304 responses pass through unchanged", async () => {
    const response = new Response(null, { status: 304 })
    expect(await responseHeadApply(response, 100, true)).toBe(response)
  })
})
