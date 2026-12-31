export function varyAcceptEncodingMerge(existing: string | null): string {
  const tokens = (existing ?? "")
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token !== "")
  if (tokens.includes("*")) return "*"
  if (tokens.some((token) => token.toLowerCase() === "accept-encoding")) return tokens.join(", ")
  return [...tokens, "Accept-Encoding"].join(", ")
}
