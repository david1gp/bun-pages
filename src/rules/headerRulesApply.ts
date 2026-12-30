import { cacheControlRevalidate } from "../response/cacheControlRevalidate.js"
import type { HttpHeaderRule } from "./HttpHeaderRule.js"
import { headerRuleMatches } from "./headerRuleMatches.js"
import { responseHeadersApply } from "./responseHeadersApply.js"

const cdnCacheHeaderNames = new Set(["cdn-cache-control", "cloudflare-cdn-cache-control"])

/**
 * Applies matching rules in order to a response using the original request path. A 404 never stays `immutable`: a
 * missing asset would otherwise be cached for good, so it is revalidated and the rules' CDN cache headers are dropped.
 */
export function headerRulesApply(rules: readonly HttpHeaderRule[], pathname: string, response: Response): Response {
  const headers: Record<string, string> = {}
  for (const rule of rules) {
    if (headerRuleMatches(rule.path, pathname)) Object.assign(headers, rule.headers)
  }
  const names = Object.keys(headers)
  if (names.length === 0) return response
  const applied = responseHeadersApply(response, headers)
  if (applied.status !== 404 || !names.some((name) => name.toLowerCase() === "cache-control")) return applied
  if (!/immutable/i.test(applied.headers.get("cache-control") ?? "")) return applied
  for (const name of names) {
    if (cdnCacheHeaderNames.has(name.toLowerCase())) applied.headers.delete(name)
  }
  applied.headers.set("Cache-Control", cacheControlRevalidate)
  return applied
}
