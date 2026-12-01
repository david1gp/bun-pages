import { etagListMatches } from "./etagListMatches.js"
import { responseNotModifiedCreate } from "./responseNotModifiedCreate.js"

/**
 * Replaces a response with `304 Not Modified` when the client copy is current: `If-None-Match` decides when present,
 * otherwise `If-Modified-Since` against `Last-Modified` (second precision).
 */
export async function responseConditionalApply(request: Request, response: Response): Promise<Response> {
  if (!requestNotModified(request, response)) return response
  try {
    await response.body?.cancel()
  } catch {
    // A discarded or locked stream must not prevent the 304.
  }
  return responseNotModifiedCreate(response)
}

function requestNotModified(request: Request, response: Response): boolean {
  const ifNoneMatch = request.headers.get("if-none-match")
  if (ifNoneMatch !== null) {
    // Without an ETag there is no validator to revalidate, so the response stays a plain 200.
    const etag = response.headers.get("etag")
    return etag !== null && etagListMatches(ifNoneMatch, etag)
  }
  const ifModifiedSince = request.headers.get("if-modified-since")
  const lastModified = response.headers.get("last-modified")
  if (ifModifiedSince === null || lastModified === null) return false
  const since = Date.parse(ifModifiedSince)
  const modified = Date.parse(lastModified)
  if (Number.isNaN(since) || Number.isNaN(modified)) return false
  return modified <= since
}
