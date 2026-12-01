import { bodyReadUpTo } from "./bodyReadUpTo.js"

const bodilessStatuses = new Set([204, 205, 304])
const eventStreamPattern = /^text\/event-stream(?:\s*;|\s*$)/i

/**
 * Turns the GET response of a HEAD request into the HEAD response: status and headers stay (`Content-Type`, `ETag`,
 * `Vary`, `Content-Encoding` and the length of an encoded body included), the body is dropped. Bun would send
 * `Content-Length: 0` for a bodiless response, so the length is set here when the GET body does not declare one:
 * - a declared `Content-Length` is kept and the body is cancelled unread (a static file is never read);
 * - an undeclared body up to `maxBytes` is read to its end, so the render completes, and its byte length is sent;
 * - a longer undeclared body is cancelled and sent as `Transfer-Encoding: chunked` without a length;
 * - an event stream is cancelled and sent the same way.
 * A 204, 205 or 304 response has no body and keeps its headers as they are.
 * This is the only place a HEAD body is read, and only to learn its length.
 */
export async function responseHeadApply(getResponse: Response, maxBytes: number): Promise<Response> {
  const headers = new Headers(getResponse.headers)
  if (bodilessStatuses.has(getResponse.status)) return bodilessCreate(getResponse, headers)
  const body = getResponse.body
  if (body === null) {
    if (!headers.has("content-length")) headers.set("Content-Length", "0")
    return bodilessCreate(getResponse, headers)
  }
  if (headers.has("content-length")) {
    await streamCancel(body)
    return bodilessCreate(getResponse, headers)
  }
  if (eventStreamPattern.test(headers.get("content-type") ?? "")) {
    await streamCancel(body)
    headers.set("Transfer-Encoding", "chunked")
    return bodilessCreate(getResponse, headers)
  }
  const read = await bodyReadUpTo(body, maxBytes)
  if (!read.complete) {
    await streamCancel(read.stream)
    headers.set("Transfer-Encoding", "chunked")
    return bodilessCreate(getResponse, headers)
  }
  headers.set("Content-Length", String(read.bytes.byteLength))
  return bodilessCreate(getResponse, headers)
}

function bodilessCreate(response: Response, headers: Headers): Response {
  return new Response(null, { status: response.status, statusText: response.statusText, headers })
}

async function streamCancel(stream: ReadableStream<Uint8Array>): Promise<void> {
  try {
    await stream.cancel()
  } catch {
    // A locked or already closed stream has nothing left to release.
  }
}
