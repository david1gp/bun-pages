/**
 * Reports whether a request may get validators, `304` handling and compression: a GET without a `Range` header. A HEAD
 * never reaches the response steps; it is answered from its GET copy (see `bunPagesCreate`).
 */
export function requestOptimizeEligible(request: Request): boolean {
  if (request.method !== "GET") return false
  return !request.headers.has("range")
}
