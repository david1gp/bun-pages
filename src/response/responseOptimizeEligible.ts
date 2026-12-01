import { cacheControlHasNoStore } from "./cacheControlHasNoStore.js"

/**
 * Reports whether a response may get validators: status 200 with a content type, not already encoded,
 * not an event stream and not `Cache-Control: no-store`.
 */
export function responseOptimizeEligible(response: Response): boolean {
  if (response.status !== 200) return false
  const contentType = response.headers.get("content-type")
  if (contentType === null || /^text\/event-stream(?:\s*;|\s*$)/i.test(contentType)) return false
  if (response.headers.has("content-encoding")) return false
  return !cacheControlHasNoStore(response.headers.get("cache-control") ?? "")
}
