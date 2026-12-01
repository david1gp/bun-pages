import type { CleanUrlResult } from "./CleanUrlResult.js"
import { cleanUrlRewrite } from "./cleanUrlRewrite.js"
import { staticFileHeadersCreate } from "./staticFileHeadersCreate.js"
import { staticPathResolve } from "./staticPathResolve.js"
import type { StaticResponseOptions } from "./StaticResponseOptions.js"

/**
 * Serves a static file for a GET/HEAD request pathname (clean URLs, 308 canonical redirects), or `null` on a miss.
 * `options` adds the weak ETag and `Last-Modified` headers and the internal compression marker; the default adds neither.
 */
export function staticResponseCreate(
  clientRoot: string,
  pathname: string,
  search: string,
  method: string,
  options: StaticResponseOptions = { validators: false, marker: false },
): Promise<Response | null> {
  if (method !== "GET" && method !== "HEAD") return Promise.resolve(null)
  return staticResponseRun(clientRoot, pathname, search, method, options)
}

async function staticResponseRun(
  clientRoot: string,
  pathname: string,
  search: string,
  method: string,
  options: StaticResponseOptions,
): Promise<Response | null> {
  const rewrite: CleanUrlResult = await cleanUrlRewrite(pathname, async (subpath) => {
    const path = staticPathResolve(clientRoot, subpath)
    return path !== null && (await Bun.file(path).exists())
  })
  if (rewrite.kind === "none") return null
  if (rewrite.kind === "redirect") {
    return new Response(null, { status: 308, headers: { location: `${rewrite.location}${search}` } })
  }
  const path = staticPathResolve(clientRoot, rewrite.fileSubpath)
  if (path === null) return null
  const file = Bun.file(path)
  if (!(await file.exists())) return null
  const headers = staticFileHeadersCreate(file, path, "application/octet-stream", options)
  if (method === "HEAD") {
    // HEAD sends no body, so the representation length is the file size; Bun would otherwise write `Content-Length: 0`.
    headers.set("Content-Length", String(file.size))
    return new Response(null, { status: 200, headers })
  }
  return new Response(file, { status: 200, headers })
}
