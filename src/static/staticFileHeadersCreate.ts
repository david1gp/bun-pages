import type { BunFile } from "bun"
import type { StaticResponseOptions } from "./StaticResponseOptions.js"
import { staticFileValidatorHeaders } from "./staticFileValidatorHeaders.js"
import { staticFileVersion } from "./staticFileVersion.js"
import { staticMarkerHeaderName } from "./staticMarkerHeaderName.js"
import { staticMarkerRegister } from "./staticMarkerRegister.js"

export function staticFileHeadersCreate(
  file: BunFile,
  path: string,
  fallbackType: string,
  options: StaticResponseOptions,
): Headers {
  const headers = new Headers({ "Content-Type": file.type || fallbackType, "Content-Length": String(file.size) })
  if (options.validators) {
    for (const [name, value] of Object.entries(staticFileValidatorHeaders(file))) headers.set(name, value)
  }
  if (options.marker) {
    headers.set(staticMarkerHeaderName, staticMarkerRegister({ path, version: staticFileVersion(file) }))
  }
  return headers
}
