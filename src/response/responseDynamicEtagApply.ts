import { bodyEtagWeakCreate } from "./bodyEtagWeakCreate.js"
import { bodyReadUpTo } from "./bodyReadUpTo.js"

/**
 * Adds a weak ETag to a dynamic response by buffering its body up to `maxBytes`. A declared `Content-Length` above the
 * limit skips buffering. A body that exceeds the limit while reading is streamed through untouched, without an ETag.
 * `withBody: false` (HEAD) keeps the headers and drops the buffered bytes.
 */
export async function responseDynamicEtagApply(
  response: Response,
  maxBytes: number,
  withBody: boolean,
): Promise<Response> {
  const declared = response.headers.get("content-length")
  if (declared !== null && Number(declared) > maxBytes) return response
  if (response.body === null) return responseWithEtag(response, new Uint8Array(0), withBody)
  const read = await bodyReadUpTo(response.body, maxBytes)
  if (!read.complete) {
    if (!withBody) {
      // HEAD sends no body, so the upstream stream is released now rather than left open.
      await read.stream.cancel().catch(() => undefined)
      return new Response(null, {
        status: response.status,
        statusText: response.statusText,
        headers: new Headers(response.headers),
      })
    }
    return new Response(read.stream, {
      status: response.status,
      statusText: response.statusText,
      headers: new Headers(response.headers),
    })
  }
  return responseWithEtag(response, read.bytes, withBody)
}

function responseWithEtag(response: Response, bytes: Uint8Array, withBody: boolean): Response {
  const headers = new Headers(response.headers)
  headers.set("ETag", bodyEtagWeakCreate(bytes))
  return new Response(withBody ? bytes : null, { status: response.status, statusText: response.statusText, headers })
}
