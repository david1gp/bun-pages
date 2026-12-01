import { staticFileHeadersCreate } from "./staticFileHeadersCreate.js"
import { staticPathResolve } from "./staticPathResolve.js"
import type { StaticResponseOptions } from "./StaticResponseOptions.js"

/**
 * Final fallback: `404.html` with status 404, else the SPA shell with 200, else a plain-text 404.
 * `options` adds validators and the compression marker to the file-based responses (default: neither).
 */
export function notFoundResponseCreate(
  clientRoot: string,
  spaFallback?: string,
  staticResponseTransform: (response: Response) => Response = (response) => response,
  options: StaticResponseOptions = { validators: false, marker: false },
): Promise<Response> {
  return notFoundResponseRun(clientRoot, spaFallback, staticResponseTransform, options)
}

async function notFoundResponseRun(
  clientRoot: string,
  spaFallback: string | undefined,
  staticResponseTransform: (response: Response) => Response,
  options: StaticResponseOptions,
): Promise<Response> {
  const notFoundPath = staticPathResolve(clientRoot, "/404.html")
  if (notFoundPath !== null) {
    const notFoundFile = Bun.file(notFoundPath)
    if (await notFoundFile.exists()) {
      return staticResponseTransform(
        new Response(notFoundFile, {
          status: 404,
          headers: staticFileHeadersCreate(notFoundFile, notFoundPath, "text/html", options),
        }),
      )
    }
  }
  if (spaFallback !== undefined) {
    const fallbackSubpath = spaFallback.startsWith("/") ? spaFallback : `/${spaFallback}`
    const fallbackPath = staticPathResolve(clientRoot, fallbackSubpath)
    if (fallbackPath !== null) {
      const fallbackFile = Bun.file(fallbackPath)
      if (await fallbackFile.exists()) {
        return staticResponseTransform(
          new Response(fallbackFile, {
            status: 200,
            headers: staticFileHeadersCreate(fallbackFile, fallbackPath, "text/html", options),
          }),
        )
      }
    }
  }
  return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain" } })
}
