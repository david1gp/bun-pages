import type { HttpRedirectRule } from "./HttpRedirectRule.js"

export function redirectsFileRender(rules: readonly HttpRedirectRule[]): string {
  return `${rules.map((rule) => `${rule.from}  ${rule.to}  ${rule.status ?? 301}`).join("\n")}\n`
}
