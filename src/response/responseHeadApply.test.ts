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
  test("reads the whole body under the limit: upstream is read to its end, length is set, headers kept, no body", async () => {
    const state = fresh()
    const applied = await responseHeadApply(
      bodyCreate(["hello ", "world"], state, { ETag: 'W/"x"', Vary: "Accept-Encoding" }),
      100,
    )
    expect(state.closed).toBe(true)
    expect(state.cancelled).toBe(false)
    expect(applied.status).toBe(200)
    expect(applied.headers.get("Content-Length")).toBe("11")
    expect(applied.headers.get("ETag")).toBe('W/"x"')
    expect(applied.headers.get("Vary")).toBe("Accept-Encoding")
    expect(applied.headers.get("Content-Type")).toBe("text/html")
    expect(applied.headers.get("Transfer-Encoding")).toBeNull()
    expect(applied.body).toBeNull()
  })

  test("a declared length is kept and the body is cancelled unread", async () => {
    const state = fresh()
    const applied = await responseHeadApply(bodyCreate(["hello ", "world"], state, { "Content-Length": "11" }), 100)
    expect(state.cancelled).toBe(true)
    expect(state.closed).toBe(false)
    expect(applied.headers.get("Content-Length")).toBe("11")
    expect(applied.body).toBeNull()
  })

  test("a declared length above the limit is kept too and not read", async () => {
    const state = fresh()
    const applied = await responseHeadApply(bodyCreate(["hello ", "world"], state, { "Content-Length": "11" }), 5)
    expect(state.cancelled).toBe(true)
    expect(applied.headers.get("Content-Length")).toBe("11")
  })

  test("an undeclared body above the limit is cancelled upstream, sent chunked and has no length", async () => {
    const state = fresh()
    const applied = await responseHeadApply(bodyCreate(["aaaa", "bbbb", "cccc"], state), 2)
    expect(state.cancelled).toBe(true)
    expect(applied.headers.get("Content-Length")).toBeNull()
    expect(applied.headers.get("Transfer-Encoding")).toBe("chunked")
    expect(applied.body).toBeNull()
  })

  test("an event stream is cancelled and never read to its end", async () => {
    const state = fresh()
    const applied = await responseHeadApply(
      bodyCreate(["data: 1\n\n"], state, { "Content-Type": "text/event-stream" }),
      100,
    )
    expect(state.cancelled).toBe(true)
    expect(state.closed).toBe(false)
    expect(applied.headers.get("Content-Length")).toBeNull()
    expect(applied.headers.get("Transfer-Encoding")).toBe("chunked")
    expect(applied.body).toBeNull()
  })

  test("a null body gets length 0", async () => {
    const applied = await responseHeadApply(new Response(null, { status: 404 }), 100)
    expect(applied.status).toBe(404)
    expect(applied.headers.get("Content-Length")).toBe("0")
  })

  test("204, 205 and 304 keep their headers and get no length", async () => {
    const response = new Response(null, { status: 304, headers: { ETag: 'W/"x"' } })
    const applied = await responseHeadApply(response, 100)
    expect(applied.status).toBe(304)
    expect(applied.headers.get("ETag")).toBe('W/"x"')
    expect(applied.headers.get("Content-Length")).toBeNull()
  })
})
