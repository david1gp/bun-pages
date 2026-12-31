import { responseHeadersApply } from "../rules/responseHeadersApply.js"
import { varyAcceptEncodingMerge } from "./varyAcceptEncodingMerge.js"

export function responseVaryAcceptEncodingAdd(response: Response): Response {
  return responseHeadersApply(response, { Vary: varyAcceptEncodingMerge(response.headers.get("vary")) })
}
