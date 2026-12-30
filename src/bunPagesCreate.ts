import { resolve } from "node:path"
import { Hono } from "hono"
import type { BunPagesConfig } from "./BunPagesConfig.js"
import { healthRouteRegister } from "./health/healthRouteRegister.js"
import { hostRedirectMiddleware } from "./host/hostRedirectMiddleware.js"
import { noindexMiddleware } from "./host/noindexMiddleware.js"
import { requestHeadAsGetFetch } from "./request/requestHeadAsGetFetch.js"
import { requestPublicCreate } from "./request/requestPublicCreate.js"
import { cacheControlRevalidate } from "./response/cacheControlRevalidate.js"
import { defaultDynamicBufferMaxBytes } from "./response/defaultDynamicBufferMaxBytes.js"
import { etagModeOf } from "./response/etagModeOf.js"
import { responseOptimizeMiddleware } from "./response/responseOptimizeMiddleware.js"
import { headerRulesApply } from "./rules/headerRulesApply.js"
import { headerRulesMiddleware } from "./rules/headerRulesMiddleware.js"
import { redirectRulesRegister } from "./rules/redirectRulesRegister.js"
import { ssrEdgeCacheApply } from "./ssr/ssrEdgeCacheApply.js"
import { notFoundResponseCreate } from "./static/notFoundResponseCreate.js"
import type { StaticResponseOptions } from "./static/StaticResponseOptions.js"
import { staticFirstMatches } from "./static/staticFirstMatches.js"
import { staticResponseCacheControlApply } from "./static/staticResponseCacheControlApply.js"
import { staticResponseCreate } from "./static/staticResponseCreate.js"

/**
 * Builds the origin Hono app. Pipeline: health → host redirects → redirect rules
 * and static rewrites → project routes → `staticFirst` static → SSR → static
 * fallback on SSR 404 → `404.html`; header rules apply to static responses by
 * default, static HTML without a rule `Cache-Control` gets `htmlCacheControl`,
 * and `X-Robots-Tag: noindex` wraps every response.
 * Without `ssrFetch` the app runs in static-only mode with an optional SPA fallback.
 */
export function bunPagesCreate(config: BunPagesConfig): Hono {
  const clientRoot = resolve(process.cwd(), config.clientRoot)
  const app = new Hono()

  const responseOptimize = config.responseOptimize === false ? undefined : (config.responseOptimize ?? {})
  // A HEAD is answered from its GET copy, so every route, SSR and static response sees GET and the HEAD headers and
  // length match GET (frameworks that strip HEAD bodies still render). `responseOptimize: false` keeps plain Hono HEAD.
  const dynamicBufferMaxBytes = responseOptimize?.dynamicBufferMaxBytes ?? defaultDynamicBufferMaxBytes
  const honoFetch = app.fetch.bind(app)
  app.fetch = ((request: Request, env?: unknown, executionCtx?: unknown) => {
    const dispatch = (dispatched: Request) => honoFetch(dispatched, env as never, executionCtx as never)
    const publicRequest = requestPublicCreate(request)
    if (responseOptimize !== undefined && publicRequest.method === "HEAD") {
      return requestHeadAsGetFetch(publicRequest, dispatch, dynamicBufferMaxBytes)
    }
    return dispatch(publicRequest)
  }) as typeof app.fetch

  // Static responses carry validators only when etag is on, and the internal marker only when compression is on.
  // The marker is always stripped by the middleware, so it is never sent when the middleware is off.
  const staticOptions: StaticResponseOptions = {
    validators: responseOptimize !== undefined && etagModeOf(responseOptimize.etag) !== "off",
    marker: responseOptimize !== undefined && responseOptimize.compression !== false,
  }
  // Outermost middleware post-processes last: ETag/304 must see every header, noindex must override header rules
  // on non-canonical hosts.
  if (responseOptimize !== undefined) app.use(responseOptimizeMiddleware(responseOptimize))
  app.use(noindexMiddleware(config.canonicalHost))
  const headerRules = config.headerRules ?? []
  const htmlCacheControl = config.htmlCacheControl ?? cacheControlRevalidate
  // In "all" mode the header rules run later as middleware, so they still override the HTML fallback.
  const applyStaticHeaders = (response: Response, pathname: string): Response =>
    staticResponseCacheControlApply(
      config.headerRulesApplyTo === "all" ? response : headerRulesApply(headerRules, pathname, response),
      htmlCacheControl,
    )
  healthRouteRegister(app, config.buildSha ?? "unknown")
  if (config.headerRulesApplyTo === "all") app.use(headerRulesMiddleware(headerRules))
  if (config.hostRedirects !== undefined && Object.keys(config.hostRedirects).length > 0) {
    app.use(hostRedirectMiddleware(config.hostRedirects))
  }
  if (config.redirectRules !== undefined)
    redirectRulesRegister(app, config.redirectRules, clientRoot, applyStaticHeaders, staticOptions)
  config.routes?.(app)

  app.all("*", async (c) => {
    const url = new URL(c.req.url)
    const isStaticMethod = c.req.method === "GET" || c.req.method === "HEAD"
    if (isStaticMethod && config.staticFirst !== undefined && staticFirstMatches(config.staticFirst, url.pathname)) {
      const staticFirst = await staticResponseCreate(clientRoot, url.pathname, url.search, c.req.method, staticOptions)
      if (staticFirst !== null) return applyStaticHeaders(staticFirst, url.pathname)
    }
    if (config.ssrFetch !== undefined) {
      let ssrResponse: Response
      try {
        ssrResponse = await config.ssrFetch(c.req.raw)
      } catch (error) {
        console.error("[bun-pages] ssrFetch threw", error)
        return c.text("SSR handler failed", 500)
      }
      if (ssrResponse.status !== 404) {
        return config.ssrEdgeCache ? ssrEdgeCacheApply(ssrResponse, c, config.ssrEdgeCache) : ssrResponse
      }
      if (isStaticMethod) {
        const fallback = await staticResponseCreate(clientRoot, url.pathname, url.search, c.req.method, staticOptions)
        if (fallback !== null) {
          try {
            await ssrResponse.body?.cancel()
          } catch {
            // A discarded or locked stream must not prevent serving the fallback.
          }
          return applyStaticHeaders(fallback, url.pathname)
        }
      }
      if (config.preserveSsrNotFound) return ssrResponse
      try {
        await ssrResponse.body?.cancel()
      } catch {
        // A discarded or locked stream must not prevent serving the fallback.
      }
    } else if (isStaticMethod) {
      const staticOnly = await staticResponseCreate(clientRoot, url.pathname, url.search, c.req.method, staticOptions)
      if (staticOnly !== null) return applyStaticHeaders(staticOnly, url.pathname)
    }
    return notFoundResponseCreate(
      clientRoot,
      config.spaFallback,
      (response) => applyStaticHeaders(response, url.pathname),
      staticOptions,
    )
  })
  return app
}
