import { bodyEtagWeakCreate } from "./bodyEtagWeakCreate.js"
import { bodyReadUpTo } from "./bodyReadUpTo.js"

export async function responseDynamicEtagApply(response: Response, maxBytes: number): Promise<Response> {
  const declared = response.headers.get("content-length")
  if (declared !== null && Number(declared) > maxBytes) return response
  if (response.body === null) return responseWithEtag(response, new Uint8Array(0))
  const read = await bodyReadUpTo(response.body, maxBytes)
  if (!read.complete) {
    return new Response(read.stream, {
      status: response.status,
      statusText: response.statusText,
      headers: new Headers(response.headers),
    })
  }
  return responseWithEtag(response, read.bytes)
}

function responseWithEtag(response: Response, bytes: Uint8Array): Response {
  const headers = new Headers(response.headers)
  headers.set("ETag", bodyEtagWeakCreate(bytes))
  return new Response(bytes, { status: response.status, statusText: response.statusText, headers })
}
