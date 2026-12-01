import { describe, expect, test } from "bun:test"
import { etagListMatches } from "./etagListMatches.js"

describe("etagListMatches", () => {
  test("matches a listed strong or weak tag against the weak response etag", () => {
    expect(etagListMatches('W/"abc"', 'W/"abc"')).toBe(true)
    expect(etagListMatches('"abc"', 'W/"abc"')).toBe(true)
    expect(etagListMatches('W/"abc"', '"abc"')).toBe(true)
  })

  test("matches any tag inside a comma separated list", () => {
    expect(etagListMatches('W/"one", "two" , W/"three"', 'W/"two"')).toBe(true)
    expect(etagListMatches('W/"one", "two"', 'W/"three"')).toBe(false)
  })

  test("treats * as matching any current representation", () => {
    expect(etagListMatches("*", 'W/"abc"')).toBe(true)
    expect(etagListMatches("*", null)).toBe(true)
  })

  test("does not match without a response etag", () => {
    expect(etagListMatches('"abc"', null)).toBe(false)
  })

  test("compares opaque tags exactly", () => {
    expect(etagListMatches('"abc"', 'W/"abcd"')).toBe(false)
  })
})
