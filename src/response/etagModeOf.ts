import type { EtagMode } from "./EtagMode.js"

/** Maps the `responseOptimize.etag` option to a mode: omitted and `true` are `static`, `false` is `off`. */
export function etagModeOf(etag: boolean | "static" | "all" | undefined): EtagMode {
  if (etag === false) return "off"
  if (etag === "all") return "all"
  return "static"
}
