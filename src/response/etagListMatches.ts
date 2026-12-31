export function etagListMatches(list: string, etag: string | null): boolean {
  const tags: string[] = list.match(/\*|(?:W\/)?"[^"]*"/g) ?? []
  if (tags.includes("*")) return true
  if (etag === null) return false
  const target = opaqueTagOf(etag)
  return tags.some((tag) => opaqueTagOf(tag) === target)
}

function opaqueTagOf(tag: string): string {
  return tag.trim().replace(/^W\//, "")
}
