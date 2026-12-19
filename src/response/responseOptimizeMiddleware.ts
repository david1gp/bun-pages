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
/** Compressed static bodies kept in memory per app: 64 MiB. */
const defaultStaticCacheMaxBytes = 64 * 1024 * 1024

/**
 * Outermost response step, registered before `noindexMiddleware` so it sees the final headers. It only handles GET (a
 * HEAD is answered from its GET copy, see `bunPagesCreate`). Order: strip the internal static marker, add
 * `Vary: Accept-Encoding` to compressible responses (even when not compressed, and even for Range requests), add a weak
 * body-hash ETag to buffered dynamic 200 bodies (only in `etag: "all"` mode; static files already carry theirs), answer
 * matching conditional requests with `304 Not Modified` (any response that has an ETag, or a Last-Modified date for
 * `If-Modified-Since`), then compress (after the 304 step, so a 304 is never compressed). A dynamic body is buffered only
 * by the body-hash step, so in the default `"static"` mode an SSR body without an app ETag is streamed and compressed as
 * it arrives. `cache` holds compressed static bodies; each app gets its own by default.
 */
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
    // Always strip the internal marker, even when nothing else applies, so it never reaches the client.
    const marker = staticMarkerTake(c)
    const request = c.req.raw
    const compressible = compressionEnabled && responseCompressEligible(c.res)
    if (compressible) contextResponseReplace(c, responseVaryAcceptEncodingAdd(c.res))
    if (!requestOptimizeEligible(request)) {
      // Range still evaluates existing validators first, but skips buffering and compression.
      if (
        request.method === "GET" &&
        request.headers.has("range") &&
        etagMode !== "off" &&
        responseOptimizeEligible(c.res)
      ) {
        const response = await responseConditionalApply(request, c.res)
        if (response !== c.res) contextResponseReplace(c, response)
      }
      return
    }
    let response = c.res
    let bodyBuffered = false
    if (etagMode === "all" && responseOptimizeEligible(response) && !response.headers.has("etag")) {
      response = await responseDynamicEtagApply(response, context.dynamicBufferMaxBytes)
      // The ETag step adds an ETag only when it buffered the whole body; an overflow streams through without one.
      bodyBuffered = response.headers.has("etag")
    }
    if (etagMode !== "off" && responseOptimizeEligible(response)) {
      response = await responseConditionalApply(request, response)
    }
    if (compressible) response = await responseEncodingApply(request, response, marker, context, bodyBuffered)
    if (response !== c.res) contextResponseReplace(c, response)
  }
}
