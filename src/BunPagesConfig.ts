import type { Context, Hono } from "hono"
import type { HttpHeaderRule } from "./rules/HttpHeaderRule.js"
import type { HttpRedirectRule } from "./rules/HttpRedirectRule.js"

export type BunPagesConfig = {
  readonly clientRoot: string
  readonly htmlCacheControl?: string | false
  readonly ssrFetch?: (request: Request) => Response | Promise<Response>
  readonly ssrEdgeCache?: {
    readonly authCookieNames: readonly string[]
    readonly isPublicRequest?: (context: Context) => boolean
    readonly browserCacheControl?: string
    readonly cdnCacheControl?: string
  }
  readonly preserveSsrNotFound?: boolean
  readonly responseOptimize?:
    | false
    | {
        readonly etag?: boolean | "static" | "all"
        readonly compression?: boolean
        readonly compressionMinBytes?: number
        readonly dynamicBufferMaxBytes?: number
      }
  readonly buildSha?: string
  readonly canonicalHost?: string | readonly string[]
  readonly hostRedirects?: Readonly<Record<string, string>>
  readonly redirectRules?: readonly HttpRedirectRule[]
  readonly headerRules?: readonly HttpHeaderRule[]
  readonly headerRulesApplyTo?: "static" | "all"
  readonly staticFirst?: readonly string[]
  readonly routes?: (app: Hono) => void
  readonly spaFallback?: string
}
