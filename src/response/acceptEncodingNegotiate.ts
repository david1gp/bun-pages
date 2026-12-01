import type { ResponseEncoding } from "./ResponseEncoding.js"

/**
 * Picks the response coding for an `Accept-Encoding` value: the highest q-value among the codings in `preference`, where
 * an explicit coding beats `*` and `q=0` means refused. Ties go to the earlier entry of `preference` (see
 * `encodingPreferenceOf`). Returns `null` (identity) when nothing is acceptable or the header is missing.
 */
export function acceptEncodingNegotiate(
  header: string | null,
  preference: readonly ResponseEncoding[],
): ResponseEncoding | null {
  if (header === null) return null
  const explicit = new Map<string, number>()
  let wildcard: number | undefined
  for (const part of header.split(",")) {
    const [rawCoding = "", ...params] = part.split(";")
    const coding = rawCoding.trim().toLowerCase()
    if (coding === "") continue
    const quality = qualityOf(params)
    if (coding === "*") wildcard = quality
    else explicit.set(coding, quality)
  }
  let best: ResponseEncoding | null = null
  let bestQuality = 0
  for (const encoding of preference) {
    const quality = explicit.get(encoding) ?? wildcard ?? 0
    if (quality > bestQuality) {
      best = encoding
      bestQuality = quality
    }
  }
  return best
}

/** Reads `q=` from the parameters; a missing q is 1, an unparseable one refuses the coding. */
function qualityOf(params: readonly string[]): number {
  for (const param of params) {
    const [name = "", value = ""] = param.split("=")
    if (name.trim().toLowerCase() !== "q") continue
    const quality = Number(value.trim())
    return Number.isFinite(quality) && quality >= 0 ? Math.min(quality, 1) : 0
  }
  return 1
}
