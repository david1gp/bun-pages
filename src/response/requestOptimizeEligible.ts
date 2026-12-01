/** Reports whether a request may get validators and `304` handling: GET or HEAD without a `Range` header. */
export function requestOptimizeEligible(request: Request): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false
  return !request.headers.has("range")
}
