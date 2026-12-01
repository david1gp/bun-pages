import type { ResponseEncoding } from "./ResponseEncoding.js"

/** Static: compressed once and cached, so the smallest output (`br`) wins ties. */
const staticPreference: readonly ResponseEncoding[] = ["br", "zstd", "gzip"]
/** Dynamic: compressed per request, so the fastest coding (`zstd`) wins ties; `br` still beats `gzip`. */
const dynamicPreference: readonly ResponseEncoding[] = ["zstd", "br", "gzip"]

/**
 * Server preference order used to break `Accept-Encoding` q-value ties: `dynamic` is zstd > br > gzip, `static` is
 * br > zstd > gzip.
 */
export function encodingPreferenceOf(kind: "static" | "dynamic"): readonly ResponseEncoding[] {
  return kind === "dynamic" ? dynamicPreference : staticPreference
}
