import type { MiddlewareHandler } from "hono"
import type { BunPagesConfig } from "../BunPagesConfig.js"
import { CompressedBytesLru } from "./CompressedBytesLru.js"
import type { CompressionContext } from "./CompressionContext.js"
import { contextResponseReplace } from "./contextResponseReplace.js"
import { defaultDynamicBufferMaxBytes } from "./defaultDynamicBufferMaxBytes.js"
import { etagModeOf } from "./etagModeOf.js"
import { requestOptimizeEligible } from "./requestOptimizeEligible.js"
import { responseCompressEligible } from "./responseCompressEligible.js"
import { responseConditionalApply } from "./responseConditionalApply.js"
import { responseDynamicEtagApply } from "./responseDynamicEtagApply.js"
import { responseEncodingApply } from "./responseEncodingApply.js"
import { responseOptimizeEligible } from "./responseOptimizeEligible.js"
import { responseVaryAcceptEncodingAdd } from "./responseVaryAcceptEncodingAdd.js"
import { staticMarkerTake } from "./staticMarkerTake.js"

type ResponseOptimizeEnabled = Exclude<NonNullable<BunPagesConfig["responseOptimize"]>, false>

const defaultCompressionMinBytes = 1024
const defaultStaticCacheMaxBytes = 64 * 1024 * 1024

export function responseOptimizeMiddleware(
  options: ResponseOptimizeEnabled,
  cache: CompressedBytesLru = new CompressedBytesLru(defaultStaticCacheMaxBytes),
): MiddlewareHandler {
  const etagMode = etagModeOf(options.etag)
  const compressionEnabled = options.compression !== false
  const context: CompressionContext = {
    minBytes: options.compressionMinBytes ?? defaultCompressionMinBytes,
    dynamicBufferMaxBytes: options.dynamicBufferMaxBytes ?? defaultDynamicBufferMaxBytes,
    cache,
  }
  return async (c, next) => {
    await next()
    const marker = staticMarkerTake(c)
    const request = c.req.raw
    const compressible = compressionEnabled && responseCompressEligible(c.res)
    if (compressible) contextResponseReplace(c, responseVaryAcceptEncodingAdd(c.res))
    if (!requestOptimizeEligible(request)) return
    const ranged = request.headers.has("range")
    let response = c.res
    let bodyBuffered = false
    if (!ranged && etagMode === "all" && responseOptimizeEligible(response) && !response.headers.has("etag")) {
      response = await responseDynamicEtagApply(response, context.dynamicBufferMaxBytes)
      bodyBuffered = response.headers.has("etag")
    }
    if (etagMode !== "off" && responseOptimizeEligible(response)) {
      response = await responseConditionalApply(request, response)
    }
    if (compressible && !ranged)
      response = await responseEncodingApply(request, response, marker, context, bodyBuffered)
    if (response !== c.res) contextResponseReplace(c, response)
  }
}
