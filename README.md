# @adaptive-ds/bun-pages

[![npm](https://img.shields.io/npm/v/@adaptive-ds/bun-pages)](https://www.npmjs.com/package/@adaptive-ds/bun-pages)
[![license](https://img.shields.io/npm/l/@adaptive-ds/bun-pages)](./LICENSE)

**Serve SSR web apps from your own Bun origin, with Cloudflare kept in front.**

Host rules, redirects, header rules, clean-URL static files and SSR in one small [Hono](https://hono.dev) app. It gives the same responses as Cloudflare Pages, without Worker invocations or the 100k/day Workers Free limit.

```text
browser ──► Cloudflare edge (TLS, WAF, cache, compression)
              ▼ cache miss
         Cloudflare Tunnel ──► Bun on your server
                                 bunPagesCreate(config)
                                   health → host rules → redirects/rewrites → routes
                                   → static → SSR → 404, header rules on every response
```

## Why

Cloudflare Pages runs SSR in a `_worker.js`, and on the free plan every request counts toward a shared daily limit. That includes `/assets/*`, fonts and images unless you have a `_routes.json`. When the limit runs out, **every** SSR site on the account goes down.

The worker wrappers themselves are tiny, usually around `server.fetch(request, { context })`, which is plain web `fetch` and runs on Bun unchanged. `bun-pages` turns that logic into typed config:

- **Same output, not Pages emulation.** No `env.ASSETS` shim and no Cache API or `waitUntil` polyfills. A parity crawler compares status codes, `Location` and headers against the live Pages host instead.
- **One code path for preview and prod.** The preview server and the production origin run the same app, so a preview is a real prod rehearsal.
- **Policy as TypeScript.** Header and redirect rules are typed lists you can unit-test. A `_headers` file can be generated from them to keep a Pages rollback target.
- **Cloudflare stays useful.** DNS, TLS, DDoS protection and edge cache (`CDN-Cache-Control`) are unchanged. Proxied traffic is not a Worker invocation. The origin now sends compressed bodies, static-file validators and 304s by default, so less data crosses the tunnel (see [Responses: validators, 304 and compression](#responses-validators-304-and-compression)).

## Install

Requirements: Bun >= 1.5.0.

```bash
bun add @adaptive-ds/bun-pages @adaptive-ds/result valibot
```

## Usage

```ts
// src/server/origin/originApp.ts
import { bunPagesCreate } from "@adaptive-ds/bun-pages/bunPagesCreate"
import { bunPagesStart } from "@adaptive-ds/bun-pages/bunPagesStart"
import server from "../../../dist/server/server.js"

export const originApp = bunPagesCreate({
  clientRoot: "dist/client",
  ssrFetch: (request) => server.fetch(request, { context: { convexUrl: process.env.CONVEX_URL } }),
  buildSha: process.env.BUILD_SHA,
  canonicalHost: "example.de", // other hosts get X-Robots-Tag: noindex
  hostRedirects: { "www.example.de": "example.de" }, // 301, keeps path + query
  redirectRules, // TS, ex-_redirects / legacy paths
  headerRules, // TS, ex-_headers
  staticFirst: ["/.well-known/*"], // served before SSR when present
  routes: (app) => {
    // project endpoints (ex-Pages Functions)
    app.get("/login/authworks/callback", authworksCallback)
  },
})

// entry: bunPagesStart(originApp) → Bun.serve, HOST/PORT env, SIGTERM drain
const started = bunPagesStart(originApp)
if (!started.success) {
  console.error(started.errorMessage, started.errorData)
  process.exit(1)
}
```

```bash
curl http://127.0.0.1:3000/api/health
# {"status":"ok","buildSha":"3f2c1ab"}
```

Fallible functions return a [`Result`](https://github.com/david1gp/result) instead of throwing.

## Request pipeline

`health → host redirects → redirect/rewrite rules → project routes → staticFirst static → SSR → static fallback on SSR 404 → 404.html`. By default, header rules apply only to responses served from `clientRoot`, including static rewrites, static fallbacks and `404.html`; they do not apply to SSR, project routes, or other responses. Rules match the original request path even for rewrites. Set `headerRulesApplyTo: "all"` to restore the previous behavior of applying rules to every response. `X-Robots-Tag: noindex` on non-canonical hosts wraps every response and takes precedence over header rules. Responses are cloned before headers are set, so immutable headers and `set-cookie` survive.

Use a rule such as `{ from: "/app/*", to: "/spa", status: 200 }` to serve the static SPA shell at matching `GET`/`HEAD` URLs without redirecting the browser. The original path still determines the response header rules. A real file at that path (including its clean-URL redirect) wins over the rewrite. The target must be a canonical local static path (e.g. `/spa` for `spa.html`); if it cannot be served, processing continues with project routes and the regular static/SSR pipeline, not with another redirect rule.

Set `preserveSsrNotFound: true` to keep the application's SSR 404 response after a static miss, for example when the response is localized.

Opt in to SSR edge caching with `ssrEdgeCache: { authCookieNames: ["session"], isPublicRequest: (c) => !c.req.path.startsWith("/admin") }`. List every auth/session cookie and exclude all private, admin, application, API and server-function paths with the predicate; configure Cloudflare to bypass those cookies as well. Only GET/HEAD 200 HTML SSR responses without `Set-Cookie` or an existing `private`, `no-store` or `no-cache` Cache-Control directive qualify. Other responses remain untouched. Defaults are browser `public, max-age=0, must-revalidate` and CDN `max-age=60, stale-while-revalidate=300, stale-if-error=86400`; override them via `browserCacheControl` and `cdnCacheControl`. Header rules configured for all responses still apply afterwards.

Without `ssrFetch` the app runs in static-only mode: static files, then `404.html` (status 404), then the optional `spaFallback` (e.g. `/spa.html`, status 200), then a plain-text 404.

Every downstream handler sees the request rebuilt on its public `https://<Host>` origin (the tunnel delivers plain http to 127.0.0.1); method, headers (including `CF-Connecting-IP`) and body are kept.

## Static files and clean URLs

Static serving is traversal-safe (percent-encoded `..` included) and answers `GET`/`HEAD` only. Internal build files at the client root (`_worker.js`, `_headers`, `_redirects`, `_routes.json`, `.vite/`) are never served. Clean URLs follow Cloudflare Pages for the files our builds emit:

| request                               | result                              |
| ------------------------------------- | ----------------------------------- |
| `/a`                                  | serves `a.html` (or `a/index.html`) |
| `/a.html`                             | `308` to `/a`                       |
| `/a/index.html`                       | `308` to `/a/`                      |
| `/dir` (only `dir/index.html` exists) | `308` to `/dir/`                    |
| `/dir/`                               | serves `dir/index.html`             |

Query strings are preserved on `308` redirects.

## Caching HTML

`htmlCacheControl` sets the `Cache-Control` of static HTML 200 responses (any file served as `text/html`, clean URLs, static rewrites and the SPA fallback included). Without it a browser may reuse a page for a guessed time without asking.

| `htmlCacheControl` | static HTML 200                                                    | static `404.html`                    |
| ------------------ | ------------------------------------------------------------------ | ------------------------------------ |
| omitted            | `public, max-age=0, must-revalidate`                               | `public, max-age=0, must-revalidate` |
| a string           | that string, e.g. `public, max-age=60, stale-while-revalidate=600` | `public, max-age=0, must-revalidate` |
| `false`            | nothing added                                                      | nothing added                        |

It is only a fallback: a `Cache-Control` from a matching header rule wins, in both `headerRulesApplyTo` modes. SSR responses, project routes and other files are not touched. A 404 is never `immutable`: when header rules would make it so (e.g. a missing file under an `/assets/*` rule), it is sent with `public, max-age=0, must-revalidate` and without the rules' `CDN-Cache-Control` / `Cloudflare-CDN-Cache-Control`.

- **Short caching is risky.** After a deploy, a still-cached page can request hashed assets that were removed. If you cache HTML at all, keep the previous deploy's assets available.
- **SSR HTML.** Use `ssrEdgeCache.browserCacheControl` (see [Request pipeline](#request-pipeline)). `ssrEdgeCache` replaces the app's own cacheable `Cache-Control` on eligible responses. For `304`, set your own `ETag` or `Last-Modified` in `ssrFetch`. The version must change on every deploy and every content change, and a date must never move backwards (for example on a rollback), otherwise visitors keep old HTML.
- **Cloudflare** may drop the `ETag` of HTML responses. `Last-Modified` survives, so static HTML still gets a `304` through `If-Modified-Since`.
- **`no-transform` (opt-in).** Adding it to the `Cache-Control` kept the `ETag` in a test on a trycloudflare.com quick tunnel (not confirmed on a real zone). Cloudflare then stopped compressing, and the origin skips compression for `no-transform` too, so those responses travel uncompressed.

## Responses: validators, 304 and compression

By default the origin adds compression and static-file validators to every response it serves, and answers `304 Not Modified` for any response that carries an ETag. Omitting `responseOptimize` enables this; no configuration is needed. Dynamic (SSR) bodies are streamed, not buffered.

```ts
bunPagesCreate({
  clientRoot: "dist/client",
  responseOptimize: {
    etag: "static", // "static" (default) | "all" | false, see below
    compression: true, // br / zstd / gzip by Accept-Encoding
    compressionMinBytes: 1024, // smaller bodies stay identity
    dynamicBufferMaxBytes: 2 * 1024 * 1024, // only used by etag "all"
  },
})
```

| option                  | default    | meaning                                                                                                                                                                                                                                                                                              |
| ----------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `responseOptimize`      | enabled    | `false` restores the exact previous behavior (no ETag, no 304, no compression, no `Vary`)                                                                                                                                                                                                            |
| `etag`                  | `"static"` | Three modes, see below. `true` is the same as `"static"`                                                                                                                                                                                                                                             |
| `compression`           | `true`     | Negotiated by `Accept-Encoding` (`q=0` refuses a coding; a higher q-value always wins). On equal q-values: static files prefer `br` > `zstd` > `gzip`, dynamic bodies prefer `zstd` > `br` > `gzip`. Static bodies are compressed once and cached in memory (64 MiB LRU); dynamic bodies per request |
| `compressionMinBytes`   | `1024`     | Bodies smaller than this are not compressed                                                                                                                                                                                                                                                          |
| `dynamicBufferMaxBytes` | `2097152`  | With `etag: "all"`: largest dynamic body buffered for its body-hash ETag. Also the buffer limit for compression when a body declares its length, and for a HEAD's `Content-Length`. A larger body is streamed through without an ETag                                                                |

### The three `etag` modes

- **`"static"` (default, and `true`).** Static files get a weak `W/"<size>-<mtime>"` ETag and `Last-Modified`. Any 200 response that already has an ETag, from the static step or set by your app, gets `304` for a matching `If-None-Match` (list, `*`, weak comparison); `If-Modified-Since` is used when there is no `If-None-Match` and the response has a `Last-Modified`. The origin never buffers or hashes a dynamic body in this mode, so SSR keeps streaming.
- **`"all"` (opt-in).** Everything in `"static"`, plus a dynamic 200 body up to `dynamicBufferMaxBytes` is buffered and gets a weak body-hash ETag `W/"<Bun.hash of body>"` (an ETag the app set is kept). A larger body is streamed through without one. Use it only when the body is stable for identical requests.
- **`false`.** No ETag, no `Last-Modified` and no `304`. Compression still works.

Why `"all"` is not the default: frameworks can embed per-request data in their HTML. TanStack Router, for example, serializes `match.updatedAt` (`Date.now()`) into every SSR payload, so the body hash never matches on a revalidation, and buffering the body only delays the first byte and holds up to `dynamicBufferMaxBytes` in memory per request. **Recommendation:** an app that wants `304` for its SSR HTML should set a real version ETag itself (for example the release sha or a content hash of its data), and keep the default `"static"` mode:

```ts
const version = `"${buildSha}"` // a strong or weak tag the app controls
ssrFetch: async (request) => {
  const response = await render(request)
  response.headers.set("ETag", version)
  return response
}
```

The origin then returns `304` with an empty body when the client sends the matching `If-None-Match`, and compresses the streamed body otherwise (the ETag is weakened to `W/` on a compressed response).

How it behaves:

- **Compression levels:** static files use brotli 11 (9 above 4 MiB), zstd 10, gzip 9. Dynamic responses use brotli 5, zstd 3, gzip 6, preferring zstd for speed. Clients without zstd, such as Safari, still get `br`. Static files above 32 MiB are not compressed.
- **Vary:** compressible responses (`text/*`, JSON, XML, JavaScript, SVG, wasm, `*+json`, `*+xml`) get `Vary: Accept-Encoding`, even when they are sent uncompressed, so caches never mix encodings. The ETag is the same weak validator for every encoding.
- **304:** keeps `ETag`, `Last-Modified`, `Cache-Control`, `CDN-Cache-Control`, `Expires`, `Vary`, `Set-Cookie` and `X-Robots-Tag`, and drops `Content-Type`, `Content-Length` and `Content-Encoding`.
- **Streaming:** in `"static"` mode a dynamic GET body is never buffered by the origin, so an SSR body without an app ETag (the default for TanStack and most frameworks) streams. The origin reads up to `compressionMinBytes` to decide, then compresses each chunk as it arrives, so the first bytes reach the client with the first chunk. A first chunk smaller than `compressionMinBytes` waits until the body reaches that size or ends. In `"all"` mode a body is buffered up to `dynamicBufferMaxBytes` to hash it. A HEAD reads a dynamic body to set `Content-Length` in either mode.
- **HEAD mirrors GET.** A HEAD request is run as a GET copy (same URL, headers and signal) through the whole pipeline: project `routes`, `ssrFetch`, static files, fallbacks and the response steps. Its answer has the GET status and headers (`Content-Type`, `ETag`, `Last-Modified`, `Vary`, `Cache-Control`, and `Content-Encoding` with the length of the encoded body) and no body. Project routes and SSR handlers therefore see `GET` for a HEAD, so frameworks that strip HEAD bodies still give the correct length. `Content-Length` is set when the GET body is known: static files use the file size (the compressed size when compressed), a dynamic body is read up to `dynamicBufferMaxBytes` (the render completes, nothing is abandoned). An identity 200 GET streams without a length, so its HEAD states the length the body would have. A dynamic body above the limit is cancelled and the HEAD is sent with `Transfer-Encoding: chunked` and no length; an event stream is cancelled and sent the same way. A declared `Content-Length` is kept and the body is not read. `304` and `204`/`205` keep their headers. `responseOptimize: false` passes HEAD through unchanged to the handlers, as before.

Skipped (no ETag, no 304 and no compression, unless noted):

- methods other than `GET` and `HEAD` (a HEAD is answered from its GET copy, so it follows the GET rules)
- `Range` requests skip body-hash ETags and compression, but existing validators are evaluated for 304 first and `Vary` is still added to compressible responses. If-Range needs a strong validator, so with the default weak ETags only date-based If-Range resumes a partial download.
- responses that already have `Content-Encoding`
- `Cache-Control: no-store` on dynamic responses (no body-hash ETag, no 304 unless the app set an ETag). A static file keeps its file validators, but gets no 304 when a header rule makes it `no-store`
- dynamic responses other than 200 (no body-hash ETag, no 304); static `404.html` keeps its file ETag, and 200 and 404 bodies are compressed
- `204`, `205`, `304` and `text/event-stream`; bodies with no `Content-Type`
- images, fonts, archives and other already compressed types
- `Cache-Control: no-transform` (no compression)

To turn a part off, set it to `false`: `responseOptimize: { compression: false }` keeps validators and 304 but serves identity; `responseOptimize: { etag: false }` keeps compression without validators or 304; `responseOptimize: false` turns the whole layer off.

## API

| export                                                          | description                                                                                                                                                                                                            |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bunPagesCreate(config)`                                        | Builds the Hono app for a `BunPagesConfig`                                                                                                                                                                             |
| `bunPagesStart(app)`                                            | `Bun.serve` on `HOST`/`PORT`, logs the address, drains on SIGTERM for up to 10 seconds before forcing connections closed, returns `Result<Server>`                                                                     |
| `BunPagesConfig`                                                | `{ clientRoot, htmlCacheControl?, ssrFetch?, ssrEdgeCache?, preserveSsrNotFound?, responseOptimize?, buildSha?, canonicalHost?, hostRedirects?, redirectRules?, headerRules?, headerRulesApplyTo?, staticFirst?, routes?, spaFallback? }` |
| `HttpRedirectRule`                                              | `{ from, to, status?, host? }`; `from` exact or one splat (`/old/*`, `/*/`); `to` may contain `:splat`. Redirects allow absolute targets and preserve the query; status `200` serves a local static target in place.   |
| `HttpHeaderRule`                                                | `{ path, headers }`; `path` exact or with `*` wildcards like Pages `_headers`                                                                                                                                          |
| `headersFileRender(rules)`                                      | Renders rules to Pages `_headers` text (transition/rollback target)                                                                                                                                                    |
| `redirectsFileRender(rules)`                                    | Renders rules to Pages `_redirects` text (host restrictions are dropped)                                                                                                                                               |
| `headerRuleMatches(pattern, pathname)`                          | Pages-style `*` path matching                                                                                                                                                                                          |
| `redirectRuleTargetResolve(rule, hostname, pathname)`           | First-match redirect target with `:splat` substituted, or `null`                                                                                                                                                       |
| `redirectRulesRegister(app, rules, clientRoot?)`                | Registers ordered rules (first match wins); `clientRoot` enables static 200 rewrites                                                                                                                                   |
| `headerRulesMiddleware(rules)`                                  | Applies all matching header rules to every response, later rules win                                                                                                                                                   |
| `hostRedirectMiddleware(hostRedirects)`                         | `www` → apex 301 to `https://<to>` + path + query                                                                                                                                                                      |
| `noindexMiddleware(canonicalHost)`                              | `X-Robots-Tag: noindex` on non-canonical hosts, status/body/cookies kept                                                                                                                                               |
| `requestPublicCreate(request)`                                  | Rebuilds the request on `https://<Host>`                                                                                                                                                                               |
| `cleanUrlRewrite(pathname, fileExists)`                         | Pure clean-URL mapping (`serve` / `redirect` / `none`)                                                                                                                                                                 |
| `CleanUrlResult`                                                | Outcome of `cleanUrlRewrite`                                                                                                                                                                                           |
| `staticPathResolve(clientRoot, subpath)`                        | Traversal-safe path resolution, `null` on escape                                                                                                                                                                       |
| `staticResponseCreate(clientRoot, pathname, search, method)`    | Static file or `308` response, `null` on miss                                                                                                                                                                          |
| `staticFirstMatches(patterns, pathname)`                        | Whether a path is served before SSR                                                                                                                                                                                    |
| `notFoundResponseCreate(clientRoot, spaFallback?)`              | `404.html` → SPA fallback → plain-text 404                                                                                                                                                                             |
| `responseHeadersApply(response, headers)`                       | Header-setting response clone preserving `set-cookie`                                                                                                                                                                  |
| `originBundleBuild({ entry, outFile, minify? })`                | `Bun.build` origin bundle (`target: "bun"`), returns `Result<outFile>`                                                                                                                                                 |
| `OriginBundleOptions`                                           | Bundle input options                                                                                                                                                                                                   |
| `originParityCheck({ baseUrlA, baseUrlB, paths, sitemapUrl? })` | Diffs status, `Location`, cache/robots/content headers and non-HTML body sha256; ignores `etag`, `last-modified`, `content-encoding`, `content-length` and `vary`; returns `Result<diffs>`                             |
| `OriginParityCheckOptions`                                      | Parity input options                                                                                                                                                                                                   |
| `OriginParityDiff`                                              | `{ path, field, a, b }`                                                                                                                                                                                                |
| `originParityCheckCli(argv)`                                    | CLI: `--a --b --paths-file [--sitemap]`; runnable via `bun`                                                                                                                                                            |
| `healthRoutePath`                                               | `/api/health`, used for deploy health checks (`Cache-Control: no-store`)                                                                                                                                               |
| `healthRouteRegister(app, buildSha)`                            | Adds the health route to an existing Hono app                                                                                                                                                                          |

## Roadmap

- [x] Host rules: `www` → apex 301, `X-Robots-Tag: noindex` on non-canonical hosts
- [x] Typed redirect rules (replace `_redirects`)
- [x] Typed header rules applied to static and SSR responses, plus a `_headers` renderer
- [x] Static files with clean URLs and `staticFirst` patterns
- [x] Rebuild the request on its public `https://<Host>` origin and keep `CF-Connecting-IP`
- [x] `404.html` fallback and path traversal protection
- [x] `Bun.build` origin bundle (`dist/origin/server.js`, no `node_modules` on the server)
- [x] `originParityCheck` crawler that diffs two hosts (Pages vs. origin)
- [ ] Per-project adoption: header/redirect table tests, parity runs against `next.*` hosts

## Development

```bash
bun install
bun run dev       # tests in watch mode
bun run test      # bun test
bun run typecheck # bun check (type-check only)
bun run build     # tsc emits dist/ with type declarations
bun run format    # bun fmt
bun run lint      # bun lint
bun run deploy    # local preflight: format check, typecheck, test, build
bun run release   # changelog via git-cliff, version bump, tag, GitHub release → npm publish via CI
```

## License

[MIT](./LICENSE) © David Siewert
