import { cacheControlHasNoTransform } from "./cacheControlHasNoTransform.js"
import { compressibleContentTypeIs } from "./compressibleContentTypeIs.js"

export function responseCompressEligible(response: Response): boolean {
  if (response.status !== 200 && response.status !== 404) return false
  if (response.headers.has("content-encoding")) return false
  if (!compressibleContentTypeIs(response.headers.get("content-type"))) return false
  return !cacheControlHasNoTransform(response.headers.get("cache-control") ?? "")
}
