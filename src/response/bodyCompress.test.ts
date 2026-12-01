import { describe, expect, test } from "bun:test"
import { brotliDecompressSync, gunzipSync, zstdDecompressSync } from "node:zlib"
import { bodyCompress } from "./bodyCompress.js"
import type { CompressionProfile } from "./CompressionProfile.js"
import type { ResponseEncoding } from "./ResponseEncoding.js"

const decoders: Record<ResponseEncoding, (bytes: Uint8Array) => Uint8Array> = {
  br: (bytes) => brotliDecompressSync(bytes),
  zstd: (bytes) => zstdDecompressSync(bytes),
  gzip: (bytes) => gunzipSync(bytes),
}

const sample = new TextEncoder().encode("<p>hello bun pages</p>\n".repeat(400))

describe("bodyCompress", () => {
  for (const encoding of ["br", "zstd", "gzip"] as const) {
    for (const profile of ["static", "dynamic"] as const satisfies CompressionProfile[]) {
      test(`${encoding} ${profile} round-trips and shrinks`, async () => {
        const compressed = await bodyCompress(sample, encoding, profile)
        expect(compressed.byteLength).toBeLessThan(sample.byteLength)
        expect(new TextDecoder().decode(decoders[encoding](compressed))).toBe(new TextDecoder().decode(sample))
      })
    }
  }
})
