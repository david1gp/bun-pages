import { describe, expect, test } from "bun:test"
import { compressionLevelOf } from "./compressionLevelOf.js"

describe("compressionLevelOf", () => {
  test("dynamic levels are brotli 4, zstd 3, gzip 6", () => {
    expect(compressionLevelOf("br", "dynamic")).toBe(4)
    expect(compressionLevelOf("zstd", "dynamic")).toBe(3)
    expect(compressionLevelOf("gzip", "dynamic")).toBe(6)
  })

  test("static levels keep brotli 11 (9 for large files)", () => {
    expect(compressionLevelOf("br", "static")).toBe(11)
    expect(compressionLevelOf("br", "static-large")).toBe(9)
  })
})
