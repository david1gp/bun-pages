import { describe, expect, test } from "bun:test"
import { bodyEtagWeakCreate } from "./bodyEtagWeakCreate.js"

describe("bodyEtagWeakCreate", () => {
  test("is a weak etag derived from the body bytes", () => {
    const first = bodyEtagWeakCreate(new TextEncoder().encode("hello"))
    expect(first).toMatch(/^W\/"[0-9a-f]+"$/)
    expect(bodyEtagWeakCreate(new TextEncoder().encode("hello"))).toBe(first)
    expect(bodyEtagWeakCreate(new TextEncoder().encode("hello!"))).not.toBe(first)
  })
})
