import { describe, expect, test } from "bun:test"
import { varyAcceptEncodingMerge } from "./varyAcceptEncodingMerge.js"

describe("varyAcceptEncodingMerge", () => {
  test("adds Accept-Encoding when Vary is missing", () => {
    expect(varyAcceptEncodingMerge(null)).toBe("Accept-Encoding")
  })

  test("keeps existing tokens in order", () => {
    expect(varyAcceptEncodingMerge("Cookie, Authorization")).toBe("Cookie, Authorization, Accept-Encoding")
  })

  test("does not duplicate an existing Accept-Encoding, in any case", () => {
    expect(varyAcceptEncodingMerge("accept-encoding")).toBe("accept-encoding")
    expect(varyAcceptEncodingMerge("Cookie,Accept-Encoding")).toBe("Cookie, Accept-Encoding")
  })

  test("a wildcard Vary stays a wildcard", () => {
    expect(varyAcceptEncodingMerge("*")).toBe("*")
    expect(varyAcceptEncodingMerge("Cookie, *")).toBe("*")
  })
})
