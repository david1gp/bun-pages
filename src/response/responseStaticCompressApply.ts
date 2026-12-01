import type { ResponseEncoding } from "./ResponseEncoding.js"
import { responseEncodedCreate } from "./responseEncodedCreate.js"
import type { StaticMarker } from "./StaticMarker.js"
import { staticCompressedBytesCreate } from "./staticCompressedBytesCreate.js"
import type { CompressedBytesLru } from "./CompressedBytesLru.js"

/**
 * Serves a static file compressed from the LRU, keyed by `path + version + encoding`. A miss compresses the file once
 * (concurrent misses share the load). Below the minimum size, or when the file cannot be read, the identity response
 * is returned unchanged.
 */
export async function responseStaticCompressApply(
  response: Response,
  marker: StaticMarker,
  encoding: ResponseEncoding,
  minBytes: number,
  cache: CompressedBytesLru,
): Promise<Response> {
  let bytes: Uint8Array | null
  try {
    bytes = await cache.getOrCreate(`${marker.path}|${marker.version}|${encoding}`, () =>
      staticCompressedBytesCreate(marker.path, marker.version, encoding, minBytes),
    )
  } catch {
    return response
  }
  if (bytes === null) return response
  try {
    await response.body?.cancel()
  } catch {
    // A discarded or locked stream must not prevent the compressed response.
  }
  return responseEncodedCreate(response, bytes, encoding)
}
