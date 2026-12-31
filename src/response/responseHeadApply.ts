import { bodyReadUpTo } from "./bodyReadUpTo.js"

const bodilessStatuses = new Set([204, 205, 304])
const eventStreamPattern = /^text\/event-stream(?:\s*;|\s*$)/i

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
  } catch {}
}
