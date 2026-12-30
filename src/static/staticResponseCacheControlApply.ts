import { cacheControlRevalidate } from "../response/cacheControlRevalidate.js"

/**
 * Fallback `Cache-Control` for a static HTML response that has none: `htmlCacheControl` on a 200, always revalidate on
 * the 404 page, nothing with `false`. Sets the header on the given response instead of cloning it, so the file body
 * stays untouched.
 */
export function staticResponseCacheControlApply(response: Response, htmlCacheControl: string | false): Response {
  if (htmlCacheControl === false || response.headers.has("cache-control")) return response
  if (!/^text\/html(?:\s*;|\s*$)/i.test(response.headers.get("content-type") ?? "")) return response
  if (response.status === 200) response.headers.set("Cache-Control", htmlCacheControl)
  if (response.status === 404) response.headers.set("Cache-Control", cacheControlRevalidate)
  return response
}
