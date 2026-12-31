import type { EtagMode } from "./EtagMode.js"

export function etagModeOf(etag: boolean | "static" | "all" | undefined): EtagMode {
  if (etag === false) return "off"
  if (etag === "all") return "all"
  return "static"
}
