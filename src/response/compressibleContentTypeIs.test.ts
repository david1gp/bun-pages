import { describe, expect, test } from "bun:test"
import { compressibleContentTypeIs } from "./compressibleContentTypeIs.js"

describe("compressibleContentTypeIs", () => {
  test("accepts text, the listed application types and svg", () => {
    expect(compressibleContentTypeIs("text/html; charset=utf-8")).toBe(true)
    expect(compressibleContentTypeIs("text/css")).toBe(true)
    expect(compressibleContentTypeIs("text/javascript;charset=utf-8")).toBe(true)
    expect(compressibleContentTypeIs("application/javascript")).toBe(true)
    expect(compressibleContentTypeIs("application/json")).toBe(true)
    expect(compressibleContentTypeIs("application/manifest+json")).toBe(true)
    expect(compressibleContentTypeIs("application/wasm")).toBe(true)
    expect(compressibleContentTypeIs("application/rss+xml")).toBe(true)
    expect(compressibleContentTypeIs("image/svg+xml")).toBe(true)
  })

  test("accepts any *+json and *+xml", () => {
    expect(compressibleContentTypeIs("application/vnd.api+json")).toBe(true)
    expect(compressibleContentTypeIs("application/problem+xml")).toBe(true)
  })

  test("rejects binary types, event streams and a missing type", () => {
    expect(compressibleContentTypeIs("image/png")).toBe(false)
    expect(compressibleContentTypeIs("font/woff2")).toBe(false)
    expect(compressibleContentTypeIs("application/octet-stream")).toBe(false)
    expect(compressibleContentTypeIs("video/mp4")).toBe(false)
    expect(compressibleContentTypeIs("text/event-stream")).toBe(false)
    expect(compressibleContentTypeIs(null)).toBe(false)
  })
})
