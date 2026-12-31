import type { ResponseEncoding } from "./ResponseEncoding.js"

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
