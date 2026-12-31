import type { HttpHeaderRule } from "./HttpHeaderRule.js"

export function headersFileRender(rules: readonly HttpHeaderRule[]): string {
  return `${rules
    .map(
      (rule) =>
        `${rule.path}\n${Object.entries(rule.headers)
          .map(([name, value]) => `  ${name}: ${value}`)
          .join("\n")}`,
    )
    .join("\n")}\n`
}
