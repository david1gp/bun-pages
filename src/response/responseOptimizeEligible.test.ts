import { describe, expect, test } from "bun:test"
import { responseOptimizeEligible } from "./responseOptimizeEligible.js"

describe("responseOptimizeEligible", () => {
  test("accepts 200 responses with a content type", () => {
    expect(responseOptimizeEligible(new Response("x", { headers: { "Content-Type": "text/html" } }))).toBe(true)
  })

  test("rejects missing content type, other statuses, encoded, no-store and event streams", () => {
    expect(responseOptimizeEligible(new Response("x"))).toBe(false)
    expect(responseOptimizeEligible(new Response("x", { status: 404, headers: { "Content-Type": "text/html" } }))).toBe(
      false,
    )
    expect(
      responseOptimizeEligible(
        new Response("x", { headers: { "Content-Type": "text/html", "Content-Encoding": "gzip" } }),
      ),
    ).toBe(false)
    expect(
      responseOptimizeEligible(
        new Response("x", { headers: { "Content-Type": "text/html", "Cache-Control": "private, no-store" } }),
      ),
    ).toBe(false)
    expect(
      responseOptimizeEligible(new Response("x", { headers: { "Content-Type": "text/event-stream; charset=utf-8" } })),
    ).toBe(false)
  })
})
