import { acceptEncodingNegotiate } from "./acceptEncodingNegotiate.js"
import type { CompressionContext } from "./CompressionContext.js"
import { encodingPreferenceOf } from "./encodingPreferenceOf.js"
import { responseDynamicCompressApply } from "./responseDynamicCompressApply.js"
import { responseStaticCompressApply } from "./responseStaticCompressApply.js"
import type { StaticMarker } from "./StaticMarker.js"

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
