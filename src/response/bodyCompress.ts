import { brotliCompress, constants, gzip } from "node:zlib"
import type { CompressionProfile } from "./CompressionProfile.js"
import { compressionLevelOf } from "./compressionLevelOf.js"
import type { ResponseEncoding } from "./ResponseEncoding.js"

export function bodyCompress(
  bytes: Uint8Array,
  encoding: ResponseEncoding,
  profile: CompressionProfile,
): Promise<Uint8Array> {
  const level = compressionLevelOf(encoding, profile)
  if (encoding === "zstd") return Bun.zstdCompress(bytes, { level })
  if (encoding === "gzip") return callbackCompress((done) => gzip(bytes, { level }, done))
  const params = { [constants.BROTLI_PARAM_QUALITY]: level }
  return callbackCompress((done) => brotliCompress(bytes, { params }, done))
}

function callbackCompress(run: (done: (error: Error | null, result: Buffer) => void) => void): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    run((error, result) => (error !== null ? reject(error) : resolve(result)))
  })
}
