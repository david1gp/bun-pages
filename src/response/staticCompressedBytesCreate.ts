import { staticFileVersion } from "../static/staticFileVersion.js"
import { bodyCompress } from "./bodyCompress.js"
import type { CompressionProfile } from "./CompressionProfile.js"
import type { ResponseEncoding } from "./ResponseEncoding.js"

/** Static files above this size are never compressed: reading them whole would spike memory on a request. */
const staticCompressMaxBytes = 32 * 1024 * 1024
/** Static files above this size use the cheaper `static-large` brotli level. */
const staticLargeBytes = 4 * 1024 * 1024

/**
 * Reads a static file and compresses it at the static level. Resolves `null` (identity) when the file is below
 * `minBytes`, above the size cap, or changed since its ETag `version` was taken. The version is checked after the read,
 * so bytes of a replaced file are never cached under the old validator.
 */
export async function staticCompressedBytesCreate(
  path: string,
  version: string,
  encoding: ResponseEncoding,
  minBytes: number,
): Promise<Uint8Array | null> {
  const file = Bun.file(path)
  if (file.size < minBytes || file.size > staticCompressMaxBytes) return null
  const profile: CompressionProfile = file.size > staticLargeBytes ? "static-large" : "static"
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (staticFileVersion(Bun.file(path)) !== version) return null
  return bodyCompress(bytes, encoding, profile)
}
