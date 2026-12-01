import type { MiddlewareHandler } from "hono"
import type { BunPagesConfig } from "../BunPagesConfig.js"

type ResponseOptimizeEnabled = Exclude<NonNullable<BunPagesConfig["responseOptimize"]>, false>
import { CompressedBytesLru } from "./CompressedBytesLru.js"
import type { CompressionContext } from "./CompressionContext.js"
import { contextResponseReplace } from "./contextResponseReplace.js"
import { requestOptimizeEligible } from "./requestOptimizeEligible.js"
import { responseCompressEligible } from "./responseCompressEligible.js"
import { responseConditionalApply } from "./responseConditionalApply.js"
import { responseDynamicEtagApply } from "./responseDynamicEtagApply.js"
import { responseEncodingApply } from "./responseEncodingApply.js"
import { responseHeadApply } from "./responseHeadApply.js"
import { responseOptimizeEligible } from "./responseOptimizeEligible.js"
import { responseVaryAcceptEncodingAdd } from "./responseVaryAcceptEncodingAdd.js"
import { staticMarkerTake } from "./staticMarkerTake.js"

const defaultDynamicBufferMaxBytes = 2 * 1024 * 1024
const defaultCompressionMinBytes = 1024
/** Compressed static bodies kept in memory per app: 64 MiB. */
const defaultStaticCacheMaxBytes = 64 * 1024 * 1024

/**
 * Outermost response step, registered before `noindexMiddleware` so it sees the final headers. Order: strip the internal
 * static marker, add `Vary: Accept-Encoding` to compressible responses (even when not compressed, and even for Range
 * or HEAD requests), then for HEAD read the body and set its `Content-Length` (and a weak ETag), since Hono drops the
 * body of a HEAD response. For GET, add a weak ETag to buffered dynamic 200 bodies (static files already carry theirs).
 * Answer matching conditional GET/HEAD requests with `304 Not Modified`, then compress GET bodies (after the 304 step,
 * so a 304 is never compressed). A dynamic GET body is buffered only by the ETag step, so an untouched stream (no ETag
 * step, or `etag: false`, e.g. `no-store` SSR) is compressed as it streams. `cache` holds compressed static bodies;
 * each app gets its own by default.
 */
export function responseOptimizeMiddleware(
  options: ResponseOptimizeEnabled,
  cache: CompressedBytesLru = new CompressedBytesLru(defaultStaticCacheMaxBytes),
): MiddlewareHandler {
  const etagEnabled = options.etag !== false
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
    let response = c.res
    const optimizable = requestOptimizeEligible(request)
    if (request.method === "HEAD") {
      const etagWanted =
        optimizable && etagEnabled && responseOptimizeEligible(response) && !response.headers.has("etag")
      response = await responseHeadApply(response, context.dynamicBufferMaxBytes, etagWanted)
    }
    if (!optimizable) {
      if (response !== c.res) contextResponseReplace(c, response)
      return
    }
    let bodyBuffered = false
    if (request.method === "GET" && etagEnabled && responseOptimizeEligible(response)) {
      if (!response.headers.has("etag")) {
        response = await responseDynamicEtagApply(response, context.dynamicBufferMaxBytes)
        // The ETag step adds an ETag only when it buffered the whole body; an overflow streams through without one.
        bodyBuffered = response.headers.has("etag")
      }
    }
    if (etagEnabled && responseOptimizeEligible(response)) {
      response = await responseConditionalApply(request, response)
    }
    if (compressible) response = await responseEncodingApply(request, response, marker, context, bodyBuffered)
    if (response !== c.res) contextResponseReplace(c, response)
  }
}
