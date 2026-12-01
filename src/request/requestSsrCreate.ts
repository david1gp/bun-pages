/**
 * The request the SSR handler sees. A HEAD request becomes a GET with the same URL, headers and signal, because SSR
 * frameworks drop the body of HEAD responses (the origin needs that body for `Content-Length`). The origin answers
 * the HEAD from the GET response, so the handler always renders a full body.
 */
export function requestSsrCreate(request: Request): Request {
  if (request.method !== "HEAD") return request
  return new Request(request, { method: "GET" })
}
