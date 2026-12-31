import type { CompressedBytesLru } from "./CompressedBytesLru.js"

export type CompressionContext = {
  readonly minBytes: number
  readonly dynamicBufferMaxBytes: number
  readonly cache: CompressedBytesLru
}
