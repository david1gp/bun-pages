import type { BunFile } from "bun"
import { staticFileVersion } from "./staticFileVersion.js"

/** Weak `ETag` (`W/"<size hex>-<mtimeMs hex>"`) and `Last-Modified` headers for a static file. */
export function staticFileValidatorHeaders(file: BunFile): Record<string, string> {
  const modified = Math.floor(file.lastModified)
  return {
    ETag: `W/"${staticFileVersion(file)}"`,
    "Last-Modified": new Date(modified).toUTCString(),
  }
}
