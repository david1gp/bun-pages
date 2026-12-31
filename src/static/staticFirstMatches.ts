import { headerRuleMatches } from "../rules/headerRuleMatches.js"

export function staticFirstMatches(patterns: readonly string[], pathname: string): boolean {
  return patterns.some((pattern) => headerRuleMatches(pattern, pathname))
}
