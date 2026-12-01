import type { CompressionProfile } from "./CompressionProfile.js"
import type { ResponseEncoding } from "./ResponseEncoding.js"

const levels: Record<CompressionProfile, Record<ResponseEncoding, number>> = {
  static: { br: 11, zstd: 10, gzip: 9 },
  "static-large": { br: 9, zstd: 10, gzip: 9 },
  dynamic: { br: 4, zstd: 3, gzip: 6 },
}

/** Compression level per encoding and profile. zstd level 19 is too slow for static files, so static uses 10. */
export function compressionLevelOf(encoding: ResponseEncoding, profile: CompressionProfile): number {
  return levels[profile][encoding]
}
