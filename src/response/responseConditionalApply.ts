import { etagListMatches } from "./etagListMatches.js"
import { responseNotModifiedCreate } from "./responseNotModifiedCreate.js"

export async function responseConditionalApply(request: Request, response: Response): Promise<Response> {
  if (!requestNotModified(request, response)) return response
  try {
    await response.body?.cancel()
  } catch {}
  return responseNotModifiedCreate(response)
}

function requestNotModified(request: Request, response: Response): boolean {
  const ifNoneMatch = request.headers.get("if-none-match")
  if (ifNoneMatch !== null) {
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
