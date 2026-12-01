const droppedHeaders = new Set(["content-type", "content-length", "content-encoding"])

/**
 * Builds a bodiless `304 Not Modified`. Validators, cache, cookie and robots headers are kept (every `set-cookie`
 * value too); representation headers are dropped.
 */
export function responseNotModifiedCreate(response: Response): Response {
  const headers = new Headers()
  response.headers.forEach((value, name) => {
    if (name === "set-cookie" || droppedHeaders.has(name)) return
    headers.append(name, value)
  })
  const withGetSetCookie = response.headers as Headers & { getSetCookie?: () => string[] }
  if (typeof withGetSetCookie.getSetCookie === "function") {
    for (const value of withGetSetCookie.getSetCookie()) headers.append("set-cookie", value)
  } else {
    const combined = response.headers.get("set-cookie")
    if (combined !== null) headers.append("set-cookie", combined)
  }
  return new Response(null, { status: 304, headers })
}
