const compressibleApplicationTypes = new Set([
  "application/javascript",
  "application/json",
  "application/xml",
  "application/manifest+json",
  "application/wasm",
  "application/ld+json",
  "application/rss+xml",
  "application/atom+xml",
  "image/svg+xml",
])

/**
 * Reports whether a `Content-Type` is worth compressing: `text/*` (except `text/event-stream`), the listed
 * application and svg types, and any `*+json` or `*+xml`.
 */
export function compressibleContentTypeIs(contentType: string | null): boolean {
  if (contentType === null) return false
  const mime = (contentType.split(";")[0] ?? "").trim().toLowerCase()
  if (mime === "text/event-stream") return false
  if (mime.startsWith("text/")) return true
  if (compressibleApplicationTypes.has(mime)) return true
  return mime.endsWith("+json") || mime.endsWith("+xml")
}
