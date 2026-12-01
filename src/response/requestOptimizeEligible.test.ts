import { describe, expect, test } from "bun:test"
import { requestOptimizeEligible } from "./requestOptimizeEligible.js"

describe("requestOptimizeEligible", () => {
  test("accepts GET without a Range header", () => {
    expect(requestOptimizeEligible(new Request("https://example.de/", { method: "GET" }))).toBe(true)
  })

  test("rejects HEAD, other methods and range requests", () => {
    expect(requestOptimizeEligible(new Request("https://example.de/", { method: "HEAD" }))).toBe(false)
    expect(requestOptimizeEligible(new Request("https://example.de/", { method: "POST" }))).toBe(false)
    expect(requestOptimizeEligible(new Request("https://example.de/", { headers: { Range: "bytes=0-10" } }))).toBe(
      false,
    )
  })
})
