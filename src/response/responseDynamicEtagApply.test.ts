import { describe, expect, test } from "bun:test"
import { responseDynamicEtagApply } from "./responseDynamicEtagApply.js"

function chunkedResponseCreate(chunks: string[], cancelled: { value: boolean }): Response {
  const encoder = new TextEncoder()
  let index = 0
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        const chunk = chunks[index++]
        if (chunk === undefined) return controller.close()
        controller.enqueue(encoder.encode(chunk))
      },
      cancel() {
        cancelled.value = true
      },
    }),
    { headers: { "Content-Type": "text/html" } },
  )
}

describe("responseDynamicEtagApply", () => {
  test("buffers a small body and adds a weak etag", async () => {
    const applied = await responseDynamicEtagApply(
      chunkedResponseCreate(["hello ", "world"], { value: false }),
      100,
      true,
    )
    expect(applied.headers.get("ETag")).toMatch(/^W\/"[0-9a-f]+"$/)
    expect(applied.headers.get("Content-Type")).toBe("text/html")
    expect(await applied.text()).toBe("hello world")
  })

  test("keeps the body out of the response for HEAD while still setting the etag", async () => {
    const applied = await responseDynamicEtagApply(chunkedResponseCreate(["hello"], { value: false }), 100, false)
    expect(applied.headers.get("ETag")).toMatch(/^W\/"[0-9a-f]+"$/)
    expect(await applied.text()).toBe("")
  })

  test("streams an oversize body untouched without an etag", async () => {
    const cancelled = { value: false }
    const applied = await responseDynamicEtagApply(chunkedResponseCreate(["aaaa", "bbbb", "cccc"], cancelled), 6, true)
    expect(applied.headers.get("ETag")).toBeNull()
    expect(applied.headers.get("Content-Type")).toBe("text/html")
    expect(await applied.text()).toBe("aaaabbbbcccc")
    expect(cancelled.value).toBe(false)
  })

  test("skips buffering when the declared content length is above the limit", async () => {
    const response = new Response("x".repeat(20), { headers: { "Content-Length": "20" } })
    const applied = await responseDynamicEtagApply(response, 10, true)
    expect(applied).toBe(response)
  })

  test("cancelling an overflow stream cancels the original body", async () => {
    const cancelled = { value: false }
    const applied = await responseDynamicEtagApply(chunkedResponseCreate(["aaaa", "bbbb", "cccc"], cancelled), 6, true)
    await applied.body?.cancel()
    expect(cancelled.value).toBe(true)
  })
})

describe("responseDynamicEtagApply HEAD", () => {
  test("a HEAD oversize body is cancelled upstream and gets no body", async () => {
    const cancelled = { value: false }
    const applied = await responseDynamicEtagApply(chunkedResponseCreate(["aaaa", "bbbb", "cccc"], cancelled), 2, false)
    expect(cancelled.value).toBe(true)
    expect(applied.headers.get("ETag")).toBeNull()
    expect(applied.body).toBeNull()
  })
})
