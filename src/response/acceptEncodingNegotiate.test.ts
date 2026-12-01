import { describe, expect, test } from "bun:test"
import { acceptEncodingNegotiate } from "./acceptEncodingNegotiate.js"

describe("acceptEncodingNegotiate", () => {
  test("prefers br over zstd over gzip when all are accepted", () => {
    expect(acceptEncodingNegotiate("gzip, zstd, br")).toBe("br")
    expect(acceptEncodingNegotiate("gzip, zstd")).toBe("zstd")
    expect(acceptEncodingNegotiate("gzip, deflate")).toBe("gzip")
  })

  test("honors q-values over server order", () => {
    expect(acceptEncodingNegotiate("br;q=0.5, gzip;q=0.9")).toBe("gzip")
    expect(acceptEncodingNegotiate("br;q=0.4, zstd;q=0.6, gzip;q=0.5")).toBe("zstd")
  })

  test("treats q=0 as refused", () => {
    expect(acceptEncodingNegotiate("br;q=0, gzip")).toBe("gzip")
    expect(acceptEncodingNegotiate("br;q=0, zstd;q=0, gzip;q=0")).toBeNull()
    expect(acceptEncodingNegotiate("gzip;q=0.000")).toBeNull()
  })

  test("a wildcard accepts what is not named explicitly", () => {
    expect(acceptEncodingNegotiate("*")).toBe("br")
    expect(acceptEncodingNegotiate("*;q=0.5, gzip;q=0")).toBe("br")
    expect(acceptEncodingNegotiate("*, br;q=0")).toBe("zstd")
    expect(acceptEncodingNegotiate("*;q=0")).toBeNull()
  })

  test("an explicit coding overrides the wildcard", () => {
    expect(acceptEncodingNegotiate("*;q=1, br;q=0")).toBe("zstd")
  })

  test("is case-insensitive and tolerates spaces", () => {
    expect(acceptEncodingNegotiate(" GZip ; q=0.8 ,  BR ")).toBe("br")
  })

  test("returns identity (null) for a missing, empty or unknown header", () => {
    expect(acceptEncodingNegotiate(null)).toBeNull()
    expect(acceptEncodingNegotiate("")).toBeNull()
    expect(acceptEncodingNegotiate("deflate, identity")).toBeNull()
  })
})
