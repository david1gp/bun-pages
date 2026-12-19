/** Reports whether a request is a GET; HEAD is answered from its GET copy (see `bunPagesCreate`). */
export function requestOptimizeEligible(request: Request): boolean {
  return request.method === "GET"
}
