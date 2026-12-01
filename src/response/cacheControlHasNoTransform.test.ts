import { describe, expect, test } from "bun:test"
import { cacheControlHasNoTransform } from "./cacheControlHasNoTransform.js"

describe("cacheControlHasNoTransform", () => {
  test("finds no-transform among other directives, case insensitively", () => {
    expect(cacheControlHasNoTransform("public, max-age=60, No-Transform")).toBe(true)
    expect(cacheControlHasNoTransform("no-transform")).toBe(true)
  })

  test("ignores other directives", () => {
    expect(cacheControlHasNoTransform("no-store")).toBe(false)
    expect(cacheControlHasNoTransform("")).toBe(false)
  })
})
