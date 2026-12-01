import { describe, expect, test } from "bun:test"
import { acceptEncodingNegotiate } from "./acceptEncodingNegotiate.js"
import { encodingPreferenceOf } from "./encodingPreferenceOf.js"

const staticNegotiate = (header: string | null) => acceptEncodingNegotiate(header, encodingPreferenceOf("static"))
const dynamicNegotiate = (header: string | null) => acceptEncodingNegotiate(header, encodingPreferenceOf("dynamic"))

describe("acceptEncodingNegotiate with the static order (br > zstd > gzip)", () => {
  test("prefers br over zstd over gzip when all are accepted", () => {
    expect(staticNegotiate("gzip, zstd, br")).toBe("br")
    expect(staticNegotiate("gzip, zstd")).toBe("zstd")
    expect(staticNegotiate("gzip, deflate")).toBe("gzip")
  })

  test("honors q-values over server order", () => {
    expect(staticNegotiate("br;q=0.5, gzip;q=0.9")).toBe("gzip")
    expect(staticNegotiate("br;q=0.4, zstd;q=0.6, gzip;q=0.5")).toBe("zstd")
  })

  test("treats q=0 as refused", () => {
    expect(staticNegotiate("br;q=0, gzip")).toBe("gzip")
    expect(staticNegotiate("br;q=0, zstd;q=0, gzip;q=0")).toBeNull()
    expect(staticNegotiate("gzip;q=0.000")).toBeNull()
  })

  test("a wildcard accepts what is not named explicitly", () => {
    expect(staticNegotiate("*")).toBe("br")
    expect(staticNegotiate("*;q=0.5, gzip;q=0")).toBe("br")
    expect(staticNegotiate("*, br;q=0")).toBe("zstd")
    expect(staticNegotiate("*;q=0")).toBeNull()
  })

  test("an explicit coding overrides the wildcard", () => {
    expect(staticNegotiate("*;q=1, br;q=0")).toBe("zstd")
  })

  test("is case-insensitive and tolerates spaces", () => {
    expect(staticNegotiate(" GZip ; q=0.8 ,  BR ")).toBe("br")
  })

  test("returns identity (null) for a missing, empty or unknown header", () => {
    expect(staticNegotiate(null)).toBeNull()
    expect(staticNegotiate("")).toBeNull()
    expect(staticNegotiate("deflate, identity")).toBeNull()
  })
})

describe("acceptEncodingNegotiate with the dynamic order (zstd > br > gzip)", () => {
  test("on equal q-values prefers zstd, then br, then gzip", () => {
    expect(dynamicNegotiate("gzip, br, zstd")).toBe("zstd")
    expect(dynamicNegotiate("gzip, br")).toBe("br")
    expect(dynamicNegotiate("br, gzip")).toBe("br")
    expect(dynamicNegotiate("gzip, deflate")).toBe("gzip")
  })

  test("q-values still win over the dynamic order", () => {
    expect(dynamicNegotiate("zstd;q=0.5, br;q=0.9")).toBe("br")
    expect(dynamicNegotiate("br;q=0.5, gzip;q=0.9")).toBe("gzip")
  })

  test("q=0 still refuses, and a wildcard tie follows the dynamic order", () => {
    expect(dynamicNegotiate("zstd;q=0, br, gzip")).toBe("br")
    expect(dynamicNegotiate("*")).toBe("zstd")
    expect(dynamicNegotiate("*, zstd;q=0")).toBe("br")
    expect(dynamicNegotiate("*;q=0")).toBeNull()
  })
})
