import { describe, expect, test } from "bun:test"
import { etagModeOf } from "./etagModeOf.js"

describe("etagModeOf", () => {
  test("omitted and true are static, all is all, false is off", () => {
    expect(etagModeOf(undefined)).toBe("static")
    expect(etagModeOf(true)).toBe("static")
    expect(etagModeOf("static")).toBe("static")
    expect(etagModeOf("all")).toBe("all")
    expect(etagModeOf(false)).toBe("off")
  })
})
