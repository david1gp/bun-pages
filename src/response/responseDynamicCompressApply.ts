import { bodyCompress } from "./bodyCompress.js"
import { bodyReadUpTo } from "./bodyReadUpTo.js"
import { bodyStreamCompress } from "./bodyStreamCompress.js"
import { responseEncodedCreate } from "./responseEncodedCreate.js"
import type { ResponseEncoding } from "./ResponseEncoding.js"

/**
 * Compresses a dynamic body. A body the ETag step already buffered is read within `maxBufferBytes` and compressed in one
 * piece (with a `Content-Length`). Any other body with an unknown length is only peeked up to `minBytes`: if it ends
 * there it is compressed whole (or stays identity below `minBytes`), otherwise it is stream-compressed from its first
 * chunk, so a streamed response (SSR) is never held back until the end. A body with a declared `Content-Length` keeps
 * the buffered path: compressed whole up to `maxBufferBytes`, streamed above it.
 */
export async function responseDynamicCompressApply(
  response: Response,
  encoding: ResponseEncoding,
  minBytes: number,
  maxBufferBytes: number,
  bodyBuffered: boolean,
): Promise<Response> {
  const body = response.body
  if (body === null) return response
  const declared = response.headers.get("content-length")
  if (declared !== null && Number(declared) < minBytes) return response
  if (declared !== null && Number(declared) > maxBufferBytes) {
    return responseEncodedCreate(response, bodyStreamCompress(body, encoding), encoding)
  }
  const limit = declared !== null || bodyBuffered ? maxBufferBytes : minBytes
  const read = await bodyReadUpTo(body, limit)
  if (!read.complete) return responseEncodedCreate(response, bodyStreamCompress(read.stream, encoding), encoding)
  if (read.bytes.byteLength < minBytes) {
    return new Response(read.bytes, {
      status: response.status,
      statusText: response.statusText,
      headers: new Headers(response.headers),
    })
  }
  return responseEncodedCreate(response, await bodyCompress(read.bytes, encoding, "dynamic"), encoding)
}
