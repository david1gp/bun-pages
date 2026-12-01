/** Clones a response without one header. Status, body and every `set-cookie` value are kept. */
export function responseHeaderDelete(response: Response, name: string): Response {
  const headers = new Headers(response.headers)
  headers.delete(name)
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}
