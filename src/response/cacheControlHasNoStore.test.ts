import { describe, expect, test } from "bun:test"
import { cacheControlHasNoStore } from "./cacheControlHasNoStore.js"

describe("cacheControlHasNoStore", () => {
  test("finds no-store among other directives, case insensitively", () => {
    expect(cacheControlHasNoStore("private, No-Store")).toBe(true)
    expect(cacheControlHasNoStore("no-store")).toBe(true)
  })

  test("ignores no-cache and similar directives", () => {
    expect(cacheControlHasNoStore("no-cache")).toBe(false)
    expect(cacheControlHasNoStore("max-age=0, must-revalidate")).toBe(false)
    expect(cacheControlHasNoStore("")).toBe(false)
  })
})
