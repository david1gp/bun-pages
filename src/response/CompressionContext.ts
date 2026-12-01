import type { CompressedBytesLru } from "./CompressedBytesLru.js"

/** Limits and the static cache a compression step needs, resolved from `responseOptimize`. */
export type CompressionContext = {
  readonly minBytes: number
  readonly dynamicBufferMaxBytes: number
  readonly cache: CompressedBytesLru
}
