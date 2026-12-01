import { responseHeadersApply } from "../rules/responseHeadersApply.js"
import { varyAcceptEncodingMerge } from "./varyAcceptEncodingMerge.js"

/** Returns the response with `Accept-Encoding` merged into its `Vary` header. */
export function responseVaryAcceptEncodingAdd(response: Response): Response {
  return responseHeadersApply(response, { Vary: varyAcceptEncodingMerge(response.headers.get("vary")) })
}
