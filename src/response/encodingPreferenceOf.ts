import type { ResponseEncoding } from "./ResponseEncoding.js"

const staticPreference: readonly ResponseEncoding[] = ["br", "zstd", "gzip"]
const dynamicPreference: readonly ResponseEncoding[] = ["zstd", "br", "gzip"]

export function encodingPreferenceOf(kind: "static" | "dynamic"): readonly ResponseEncoding[] {
  return kind === "dynamic" ? dynamicPreference : staticPreference
}
