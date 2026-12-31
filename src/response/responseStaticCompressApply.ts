import type { CompressedBytesLru } from "./CompressedBytesLru.js"
import type { ResponseEncoding } from "./ResponseEncoding.js"
import { responseEncodedCreate } from "./responseEncodedCreate.js"
import type { StaticMarker } from "./StaticMarker.js"
import { staticCompressedBytesCreate } from "./staticCompressedBytesCreate.js"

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
  } catch {}
  return responseEncodedCreate(response, bytes, encoding)
}
