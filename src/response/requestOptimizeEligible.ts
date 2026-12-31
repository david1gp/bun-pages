export function requestOptimizeEligible(request: Request): boolean {
  return request.method === "GET"
}
