import { bodyEtagWeakCreate } from "./bodyEtagWeakCreate.js"
import { bodyReadUpTo } from "./bodyReadUpTo.js"

const bodilessStatuses = new Set([204, 205, 304])
const eventStreamPattern = /^text\/event-stream(?:\s*;|\s*$)/i

/**
 * Answers a HEAD request from the response the route produced. Hono drops the body of a HEAD response and Bun then
 * writes `Content-Length: 0`, so the body is read here first: the render completes (no abandoned stream) and the
 * representation length is known. Up to `maxBytes` the body is buffered: `Content-Length` is its byte length, and a
 * weak ETag is added when `etagWanted`. A declared `Content-Length` above the limit is kept and the body is drained
 * without buffering. An undeclared body above the limit is cancelled and sent as `Transfer-Encoding: chunked` instead.
 * Event streams are never read: they are cancelled.
 */
export async function responseHeadApply(response: Response, maxBytes: number, etagWanted: boolean): Promise<Response> {
  if (bodilessStatuses.has(response.status)) return response
  const headers = new Headers(response.headers)
  if (response.body === null) {
    if (!headers.has("content-length")) headers.set("Content-Length", "0")
    if (etagWanted) headers.set("ETag", bodyEtagWeakCreate(new Uint8Array(0)))
    return bodilessCreate(response, headers)
  }
  if (eventStreamPattern.test(headers.get("content-type") ?? "")) {
    await streamCancel(response.body)
    if (!headers.has("content-length")) headers.set("Transfer-Encoding", "chunked")
    return bodilessCreate(response, headers)
  }
  const declared = headers.get("content-length")
  if (declared !== null && Number(declared) > maxBytes) {
    await bodyDrain(response.body)
    return bodilessCreate(response, headers)
  }
  const read = await bodyReadUpTo(response.body, maxBytes)
  if (!read.complete) {
    await streamCancel(read.stream)
    headers.delete("content-length")
    headers.set("Transfer-Encoding", "chunked")
    return bodilessCreate(response, headers)
  }
  headers.set("Content-Length", String(read.bytes.byteLength))
  if (etagWanted) headers.set("ETag", bodyEtagWeakCreate(read.bytes))
  return bodilessCreate(response, headers)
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

async function bodyDrain(body: ReadableStream<Uint8Array>): Promise<void> {
  const reader = body.getReader()
  try {
    for (;;) {
      const { done } = await reader.read()
      if (done) return
    }
  } catch {
    // An upstream failure after the headers are known only ends the body early.
  }
}
