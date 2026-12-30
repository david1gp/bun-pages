import type { Context, Hono } from "hono"
import type { HttpHeaderRule } from "./rules/HttpHeaderRule.js"
import type { HttpRedirectRule } from "./rules/HttpRedirectRule.js"

export type BunPagesConfig = {
  /** Directory of the built client files, resolved against `process.cwd()` when relative. */
  readonly clientRoot: string
  /**
   * `Cache-Control` of static HTML 200 responses (files served from `clientRoot` as `text/html`, clean URLs included).
   * Default `public, max-age=0, must-revalidate`; `false` adds nothing. A `Cache-Control` from a matching header rule
   * wins. The static 404 page never gets a custom string, only the default. SSR and project routes are not touched.
   */
  readonly htmlCacheControl?: string | false
  /** Renders every request that no earlier pipeline step answered. Omit for static-only mode. */
  readonly ssrFetch?: (request: Request) => Response | Promise<Response>
  /** Opt in to edge caching for eligible public SSR HTML; configure all auth/session cookie names. */
  readonly ssrEdgeCache?: {
    readonly authCookieNames: readonly string[]
    readonly isPublicRequest?: (context: Context) => boolean
    readonly browserCacheControl?: string
    readonly cdnCacheControl?: string
  }
  /**
   * Return the SSR 404 unchanged after a static-file miss, e.g. for localized not-found pages.
   * Defaults to false: discard the SSR response and use the normal 404.html/SPA fallback.
   * A matching static GET/HEAD response always takes precedence.
   */
  readonly preserveSsrNotFound?: boolean
  /**
   * Origin response optimization: validators (ETag, Last-Modified), `304 Not Modified` and compression.
   * Omitting the option enables everything; `responseOptimize: false` restores the exact pre-optimization behavior.
   */
  readonly responseOptimize?:
    | false
    | {
        /**
         * ETag handling. Default `"static"`.
         * - `"static"` (and `true`): weak ETag and `Last-Modified` on static files, and `304 Not Modified` for matching
         *   `If-None-Match` / `If-Modified-Since` on any response that already has an ETag (set by the app) or a
         *   `Last-Modified`. Dynamic bodies are never buffered or hashed, so they stream.
         * - `"all"`: also buffers dynamic 200 bodies up to `dynamicBufferMaxBytes` and adds a weak body-hash ETag (an
         *   existing ETag is kept). Opt-in: a framework that embeds per-request data in its HTML, such as TanStack Router's
         *   `match.updatedAt` (`Date.now()` in every SSR payload), changes the body on every render, so the hash never
         *   matches and buffering only delays the response. Apps that want 304 on SSR HTML should set a real version ETag.
         * - `false`: no ETag and no 304 at all (compression is unaffected).
         */
        readonly etag?: boolean | "static" | "all"
        /**
         * Negotiated `br` / `zstd` / `gzip` for compressible bodies. Ties on `Accept-Encoding` q-values: static files prefer
         * `br`, dynamic bodies prefer `zstd` (fastest to compress). Default `true`.
         */
        readonly compression?: boolean
        /** Smallest body in bytes that is worth compressing. Default `1024`. */
        readonly compressionMinBytes?: number
        /**
         * Largest dynamic body read in full, in bytes: buffered for its body-hash ETag (`etag: "all"` only), read to give
         * a HEAD its `Content-Length`, and buffered for compression when its length is declared. Larger bodies, or bodies
         * that exceed the limit while reading, are streamed through. Default `2097152`.
         */
        readonly dynamicBufferMaxBytes?: number
      }
  /** Build identifier reported by the health route, e.g. the git sha of the deployed release. */
  readonly buildSha?: string
  /** Host(s) serving the canonical production site; every other host gets `X-Robots-Tag: noindex`. */
  readonly canonicalHost?: string | readonly string[]
  /** `www.example.de` → `example.de`: 301 to `https://<to>` + same path + query. */
  readonly hostRedirects?: Readonly<Record<string, string>>
  /** Ordered redirect and static 200 rewrite rules, first match wins (ex-`_redirects`). */
  readonly redirectRules?: readonly HttpRedirectRule[]
  /** Ordered header rules, all matches apply in order with later rules winning (ex-`_headers`). */
  readonly headerRules?: readonly HttpHeaderRule[]
  /** Apply header rules to static responses only (default), or to all responses for legacy behavior. */
  readonly headerRulesApplyTo?: "static" | "all"
  /** Path patterns (same `*` syntax as header rules) served from static files before SSR when present. */
  readonly staticFirst?: readonly string[]
  /** Project endpoints (ex-Pages Functions), registered before the static/SSR steps. */
  readonly routes?: (app: Hono) => void
  /** Static-only fallback (e.g. `"/spa.html"`): served with 200 when no static file and no `404.html` matched. */
  readonly spaFallback?: string
}
