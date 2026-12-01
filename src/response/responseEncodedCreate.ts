import type { ResponseEncoding } from "./ResponseEncoding.js"

/**
 * Builds the encoded response: status and headers are copied, `Content-Encoding` is set, and `Content-Length` is set
 * for a buffered body. A streamed body has no length, so any `Content-Length` is dropped. A strong `ETag` is weakened:
 * a compressed representation is a different representation, so a strong validator would be wrong.
 */
export function responseEncodedCreate(
  response: Response,
  body: Uint8Array | ReadableStream<Uint8Array>,
  encoding: ResponseEncoding,
): Response {
  const headers = new Headers(response.headers)
  headers.delete("content-length")
  headers.set("Content-Encoding", encoding)
  const etag = headers.get("etag")
  if (etag !== null && !etag.startsWith("W/")) headers.set("ETag", `W/${etag}`)
  if (body instanceof Uint8Array) headers.set("Content-Length", String(body.byteLength))
  return new Response(body, { status: response.status, statusText: response.statusText, headers })
}
