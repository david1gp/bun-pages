# ETag, If-None-Match/304 and compression by default

## Goal

`@adaptive-ds/bun-pages` origin responses get, by default: validators (ETag, Last-Modified for static), conditional
`304 Not Modified` handling, and `Accept-Encoding` negotiated compression (br / zstd / gzip). This cuts origin → Cloudflare
tunnel bytes and lets Cloudflare/browsers revalidate cheaply. Release it, then roll out to the consumer projects
(coachingcompany first, then filmschauspielschule, eventoren, allgroups-chat, semesterkur) and prove the improvement
with before/after measurements.

## Context

- Repo: `/adaptive/bun-pages` (branch `main`, remote `origin` = github `david1gp/bun-pages`). Bun 1.4.5, Hono. Measurements here were made on Bun 1.4.5; Bun 1.5 replaced its compression encoders.
- Pipeline in `src/bunPagesCreate.ts`: noindex middleware (outer) → health → header rules → host redirects → redirect
  rules → project routes → staticFirst → ssrFetch → static fallback → `notFoundResponseCreate`.
- Static files: `src/static/staticResponseCreate.ts` uses `Bun.file` (cheap `size` / `lastModified`).
- Today there is no ETag/304/compression; README says Cloudflare covers it. That stance is being reversed (README must be
  updated). `src/parity/originParityCheck.ts` compares origin vs Pages headers.
- Code style: one export per file named after the export, subject-first names, `Result` (`#result`) instead of throws,
  thin exported wrapper. Biome formatting (no semicolons, width 120). Conventional commits.
- Checks: `bun run test`, `bun run typecheck`, `bun run format:check`; full preflight `bun run deploy`. No e2e suite.
- Release: `bun run release` (`ops/release.sh`: git-cliff changelog, bump, tag `v*`, push, GitHub release; tag push
  triggers `.github/workflows/publish.yml` → npm publish).
- Consumers depend via `"file:/adaptive/bun-pages"` (they consume the checkout's built `dist/`, so `/adaptive/bun-pages`
  main must be built, then `bun install` in the consumer refreshes it). Preview deploy per project:
  `bun run preview:deploy` (or the project's documented equivalent), `preview:status`, `preview:logs`.
  Preview URLs: coachingcompany.wonder1.de, preview.filmschauspielschule.wonder1.de, eventoren.wonder1.de,
  allgroups-chat.wonder1.de, semesterkur.wonder1.de (behind Cloudflare). Production frontends are Cloudflare Pages and
  are NOT part of this rollout.
- eventoren and semesterkur had unrelated uncommitted changes; a separate task commits and pushes them first.

## Decisions

- New optional config `responseOptimize?: false | { etag?: boolean; compression?: boolean; compressionMinBytes?: number; dynamicBufferMaxBytes?: number }`.
  Default (undefined) = everything on. `false` disables the whole layer (exact old behavior).
- Implemented as ONE outermost Hono middleware (registered before `noindexMiddleware`, so it post-processes last and
  sees final headers) plus validator headers set directly in `staticResponseCreate` / `notFoundResponseCreate`.
- Applies only to GET/HEAD responses with status 200 (304 logic) / 200 + 404 bodies (compression). Skip: other
  methods, `Range` requests, responses already having `Content-Encoding`, `Cache-Control: no-store` (no ETag), 204/205/304,
  `text/event-stream`, bodies without content-type.
- Static ETag: weak `W/"<size hex>-<mtimeMs hex>"` + `Last-Modified` from `Bun.file`, set in static response creation.
- Dynamic ETag (opt-in via `etag: "all"` since v0.7.0; SSR, routes, anything without ETag): buffer the body if `Content-Length` unknown or ≤
  `dynamicBufferMaxBytes` (default 2 MiB); if it exceeds the limit while reading, stream the rest through untouched (no
  ETag, still may compress via stream). ETag = weak `W/"<Bun.hash(body) hex>"`. Do not overwrite an existing ETag.
- Conditional: `If-None-Match` (list, `*`, weak comparison) wins over `If-Modified-Since` (only when no INM and
  Last-Modified present). Match → 304, empty body, keep ETag, Last-Modified, Cache-Control, CDN-Cache-Control,
  Expires, Vary, Content-Location, Set-Cookie, X-Robots-Tag and other non-representation headers; drop Content-Type,
  Content-Length, Content-Encoding.
- Compression: compressible types only (`text/*`, `application/{javascript,json,xml,manifest+json,wasm,ld+json,rss+xml,atom+xml}`,
  `image/svg+xml`, `*+json`, `*+xml`), body ≥ `compressionMinBytes` (default 1024). Preference by client support:
  `br` > `zstd` > `gzip` (respect `q=0`). Add `Vary: Accept-Encoding` (merge, no duplicates) to every compressible
  response even when not compressed. Set `Content-Length` for buffered compressed bodies; remove it for streamed.
  ETag stays the same weak validator across encodings.
- Static compression: compressed bytes cached in memory keyed by `path + etag + encoding`, LRU bounded by total bytes
  (default 64 MiB). Brotli quality 11 for static (cached), dynamic: brotli quality 5, zstd level 3, gzip level 6. Use
  `node:zlib` async APIs / Bun built-ins (`Bun.zstdCompress`, `zlib.brotliCompress`, `zlib.gzip`); no new dependencies.
- HEAD: same headers as GET would get (ETag, Vary; Content-Encoding allowed), no body.
- Health route stays `no-store` and uncompressed-or-compressed is irrelevant (tiny, below min bytes).
- `originParityCheck` must ignore `etag`, `last-modified`, `content-encoding`, `content-length`, `vary` differences.
- Version bump: feature → minor (`0.6.0`) via `bun run release`.

## Tasks

1. [x] Worktree setup + validators/304: worktree from `main`, `bun install`; static ETag/Last-Modified; middleware with
       dynamic buffering ETag + 304 handling; config type + `responseOptimize: false`; unit tests.
2. [x] Compression in the same middleware (negotiation, static LRU cache, dynamic + streamed), unit tests incl. 304 +
       compression interplay, HEAD, Range skip, existing tests green.
3. [x] Parity check ignore list, README/config docs, independent review of tasks 1–2, `bun run deploy` preflight.
4. [x] Baseline measurement (in parallel with 1–3): coachingcompany preview before change.
5. [x] Commit (conventional), merge to `main`, build `dist`, `bun run release`, cleanup worktree.
6. [x] coachingcompany: `bun install`, check its own header code, preview deploy, health, re-measure, compare.
7. [x] Roll out to filmschauspielschule, eventoren, allgroups-chat, semesterkur (preview deploy + quick measurement each).

## Measurement method

Same URLs before/after against the public preview host (through Cloudflare) AND directly against the local origin port
(from `project-registry svc status`): HTML page `/`, one large JS asset, one CSS asset. For each: response bytes
(`curl -so /dev/null -w '%{size_download} %{http_code} %{time_starttransfer} %{time_total}'`) with
`Accept-Encoding: br, gzip` and without, conditional re-request with the received ETag (expect 304, near-zero bytes),
median of 10 runs. Record `content-encoding`, `etag`, `cf-cache-status`, `vary`.

## Current context

- Worktree: `/tmp/bun-pages-wt.IwLo/bun-pages`, branch `feat/etag-304-compression` (uncommitted). Task 1 done: middleware `src/response/responseOptimizeMiddleware.ts` (compression seam after 304 step), helpers in `src/response/`, static validators `src/static/staticFileValidatorHeaders.ts`. 304 only when an ETag exists. Note: `etag: false` currently makes the middleware a no-op; Task 2 done (173 tests pass): fixed etag:false; static responses carry internal `X-Bun-Pages-Static` UUID marker → process map → stripped by middleware; `CompressedBytesLru` cache; HEAD never gets Content-Encoding; strong app ETag weakened when compressed. Sanity: 220 KB JS → br 29 KB, 150 KB HTML → br 23 KB.
- Task 4 done: baseline in `/tmp/perf/coachingcompany-baseline.md`, reusable bench `/tmp/perf/bench.ts`, curl matrix
  `/tmp/perf/curl-matrix.sh`. Origin `127.0.0.1:3055` (`proj-coachingcompany-preview-web.service`). Public preview is
  served via Caddy (`via: 1.1 Caddy`), NOT Cloudflare, and is uncompressed today (`/` = 159 KB raw). coachingcompany HTML
  is `no-store` (so no HTML ETag by design); assets are `immutable`.
- Task 3 done (181 tests, `bun run deploy` passes): fixed HEAD upstream cancel, static cache version recheck, LRU null
  entries, brotli q9 above 1 MiB static, 32 MiB static compression cap; parity check already allowlists headers; README updated.
- Decision: buffering is only for the ETag step. Responses that get no ETag (no-store, `etag:false`) must stream-compress
  (peek `compressionMinBytes` only) to keep SSR TTFB. Done (task 3b, 192 tests): per-chunk flush in stream compression; first byte ~3-4 ms for br/zstd/gzip.
- Task 5 done: released v0.6.0 (tag `v0.6.0`, commit `b77cc6c`, npm published), `dist/` rebuilt on main, worktree removed.
- Task 6 done: coachingcompany preview on 0.6.0 (no project changes needed; `file:` dep has no version pin, so consumers
  just `bun install` + `bun run preview:deploy`). Wire bytes −66…−88%, 304s for assets, Caddy passes encoding through.
  Localhost HTML TTFB +5…10 ms (host noisy, load ~3.5). Results `/tmp/perf/coachingcompany-after.md`.
- Task 6b done (`/tmp/perf/coachingcompany-controlled.md`): page bundle (`/`+JS+CSS) 377 KB → 70 KB; modeled 10 Mbit/s
  405 → 166 ms (−59%), 50 Mbit/s 164 → 121 ms (−26%); throughput unchanged. 159 KB HTML CPU: zstd3 0.6 ms / 27.3 KB,
  gzip6 1.6 ms / 29.4 KB, br5 3.2 ms / 24.5 KB. Browser check OK (renders, nav, mobile, no console errors).
- Done (task 6c, released v0.6.1, coachingcompany redeployed; `/` → zstd, Safari-style → br, CSS → br): dynamic (non-static) responses prefer zstd > br > gzip on q-ties and use brotli
  quality 4; static keeps br > zstd > gzip (cached, max ratio).
- Task 7 done: all five previews on 0.6.1, no consumer code changes needed. Side fixes in consumers: fss stale test,
  semesterkur + eventoren obsolete tanstack patches, allgroups-chat catalog/assets tests, allgroups preview data restore.
- v0.6.2: HEAD keeps the representation Content-Length (static via `file.size`, dynamic by reading the body up to
  `dynamicBufferMaxBytes`, which also stops `SSR_STREAM_ABANDONED` on HEAD). `responseOptimize: false` keeps old SSR HEAD.
- v0.6.3: SSR HEAD rendered as GET. v0.6.4: every HEAD (all routes, incl. consumer `routes`) is dispatched as GET
  through the whole pipeline and answered with the GET headers (incl. Content-Encoding/encoded length), no body.
- Research: TanStack Router serializes `match.updatedAt` (`u:` = Date.now()) into every SSR payload; no option controls
  it and zeroing it changes hydration (staleness/GC). Body-hash ETags on SSR HTML therefore never match.
- Decision (task 7b, v0.7.0): `responseOptimize.etag?: boolean | "static" | "all"`, default `"static"` = validators for
  static files + conditional (304) handling for any response that already carries an ETag (app-set); NO body buffering
  for a dynamic ETag. `"all"` = previous behavior (buffer + body-hash dynamic ETag). `true` = alias of `"static"`.
  `false` = no ETag/304. Dynamic responses then stream-compress (existing no-ETag path).
- Task 7b done: v0.7.0 released.
- Task 8 done: all five previews on 0.7.0; HTML zstd/br without ETag, assets br + ETag + 304, HEAD = GET headers
  (incl. coachingcompany `/sitemap.xml`), no new `SSR_STREAM_ABANDONED`. Final timings `/tmp/perf/final-*.md`.
