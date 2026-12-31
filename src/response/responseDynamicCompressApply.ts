import { bodyCompress } from "./bodyCompress.js"
import { bodyReadUpTo } from "./bodyReadUpTo.js"
import { bodyStreamCompress } from "./bodyStreamCompress.js"
import type { ResponseEncoding } from "./ResponseEncoding.js"
import { responseEncodedCreate } from "./responseEncodedCreate.js"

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
