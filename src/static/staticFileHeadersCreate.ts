import type { BunFile } from "bun"
import { staticFileValidatorHeaders } from "./staticFileValidatorHeaders.js"
import { staticFileVersion } from "./staticFileVersion.js"
import { staticMarkerHeaderName } from "./staticMarkerHeaderName.js"
import { staticMarkerRegister } from "./staticMarkerRegister.js"
import type { StaticResponseOptions } from "./StaticResponseOptions.js"

/** Headers of a file-backed response: content type, then validators and the static marker as the options ask. */
export function staticFileHeadersCreate(
  file: BunFile,
  path: string,
  fallbackType: string,
  options: StaticResponseOptions,
): Headers {
  const headers = new Headers({ "Content-Type": file.type || fallbackType })
  if (options.validators) {
    for (const [name, value] of Object.entries(staticFileValidatorHeaders(file))) headers.set(name, value)
  }
  if (options.marker) {
    headers.set(staticMarkerHeaderName, staticMarkerRegister({ path, version: staticFileVersion(file) }))
  }
  return headers
}
