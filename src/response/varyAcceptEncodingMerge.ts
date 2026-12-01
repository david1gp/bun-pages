/**
 * Merges `Accept-Encoding` into a `Vary` value without duplicating it and keeping the existing tokens in order
 * (`Cookie, Authorization` becomes `Cookie, Authorization, Accept-Encoding`). A `*` is kept as is.
 */
export function varyAcceptEncodingMerge(existing: string | null): string {
  const tokens = (existing ?? "")
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token !== "")
  if (tokens.includes("*")) return "*"
  if (tokens.some((token) => token.toLowerCase() === "accept-encoding")) return tokens.join(", ")
  return [...tokens, "Accept-Encoding"].join(", ")
}
