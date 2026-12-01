import { cacheControlHasNoTransform } from "./cacheControlHasNoTransform.js"
import { compressibleContentTypeIs } from "./compressibleContentTypeIs.js"

/**
 * Reports whether a response is a compressible candidate: status 200 or 404, a compressible content type, not already
 * encoded and not `Cache-Control: no-transform`. Such responses get `Vary: Accept-Encoding`, even when not compressed.
 */
export function responseCompressEligible(response: Response): boolean {
  if (response.status !== 200 && response.status !== 404) return false
  if (response.headers.has("content-encoding")) return false
  if (!compressibleContentTypeIs(response.headers.get("content-type"))) return false
  return !cacheControlHasNoTransform(response.headers.get("cache-control") ?? "")
}
