import type { CleanUrlResult } from "./CleanUrlResult.js"

export function cleanUrlRewrite(
  pathname: string,
  fileExists: (subpath: string) => boolean | Promise<boolean>,
): Promise<CleanUrlResult> {
  return cleanUrlRewriteRun(pathname, fileExists)
}

async function cleanUrlRewriteRun(
  pathname: string,
  fileExists: (subpath: string) => boolean | Promise<boolean>,
): Promise<CleanUrlResult> {
  if (pathname.endsWith("/index.html")) {
    if (await fileExists(pathname)) return { kind: "redirect", location: pathname.slice(0, -"index.html".length) }
    return { kind: "none" }
  }
  if (pathname.endsWith(".html")) {
    if (await fileExists(pathname)) return { kind: "redirect", location: pathname.slice(0, -".html".length) }
    return { kind: "none" }
  }
  if (pathname.endsWith("/")) {
    if (await fileExists(`${pathname}index.html`)) return { kind: "serve", fileSubpath: `${pathname}index.html` }
    return { kind: "none" }
  }
  if (await fileExists(pathname)) return { kind: "serve", fileSubpath: pathname }
  if (await fileExists(`${pathname}.html`)) return { kind: "serve", fileSubpath: `${pathname}.html` }
  if (await fileExists(`${pathname}/index.html`)) return { kind: "redirect", location: `${pathname}/` }
  return { kind: "none" }
}
