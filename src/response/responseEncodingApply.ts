import { acceptEncodingNegotiate } from "./acceptEncodingNegotiate.js"
import type { CompressionContext } from "./CompressionContext.js"
import { encodingPreferenceOf } from "./encodingPreferenceOf.js"
import { responseDynamicCompressApply } from "./responseDynamicCompressApply.js"
import { responseStaticCompressApply } from "./responseStaticCompressApply.js"
import type { StaticMarker } from "./StaticMarker.js"

/**
 * Compresses a 200 or 404 response for the negotiated `Accept-Encoding`. Static files (carrying a marker) come from the
 * LRU and break q-value ties with `br` first; everything else is compressed per request and breaks ties with `zstd`
 * first (faster to compress). `bodyBuffered` says the ETag step already holds the whole body. Identity-only clients get
 * the response unchanged. A HEAD is never compressed here: it carries the encoding of its GET copy.
 */
export async function responseEncodingApply(
  request: Request,
  response: Response,
  marker: StaticMarker | null,
  context: CompressionContext,
  bodyBuffered: boolean,
): Promise<Response> {
  if (request.method !== "GET") return response
  if (response.status !== 200 && response.status !== 404) return response
  const preference = encodingPreferenceOf(marker === null ? "dynamic" : "static")
  const encoding = acceptEncodingNegotiate(request.headers.get("accept-encoding"), preference)
  if (encoding === null) return response
  if (marker !== null) {
    return responseStaticCompressApply(response, marker, encoding, context.minBytes, context.cache)
  }
  return responseDynamicCompressApply(response, encoding, context.minBytes, context.dynamicBufferMaxBytes, bodyBuffered)
}
