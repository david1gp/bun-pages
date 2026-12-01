import { describe, expect, test } from "bun:test"
import { requestOptimizeEligible } from "./requestOptimizeEligible.js"

describe("requestOptimizeEligible", () => {
  test("accepts GET and HEAD without a Range header", () => {
    expect(requestOptimizeEligible(new Request("https://example.de/", { method: "GET" }))).toBe(true)
    expect(requestOptimizeEligible(new Request("https://example.de/", { method: "HEAD" }))).toBe(true)
  })

  test("rejects other methods and range requests", () => {
    expect(requestOptimizeEligible(new Request("https://example.de/", { method: "POST" }))).toBe(false)
    expect(requestOptimizeEligible(new Request("https://example.de/", { headers: { Range: "bytes=0-10" } }))).toBe(
      false,
    )
  })
})
