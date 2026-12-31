const regExpSpecial = /[.+?^${}()|[\]\\]/g

export function headerRuleMatches(pattern: string, pathname: string): boolean {
  if (!pattern.includes("*")) return pattern === pathname
  const source = pattern
    .split("*")
    .map((part) => part.replace(regExpSpecial, "\\$&"))
    .join(".*")
  return new RegExp(`^${source}$`).test(pathname)
}
