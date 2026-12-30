import { relative, resolve, sep } from "node:path"

/** Build and Cloudflare Pages control files at the client root that describe the deployment and are never public. */
const internalRootNames = new Set(["_worker.js", "_headers", "_redirects", "_routes.json", ".vite"])

/**
 * Resolves a request subpath to a file under `clientRoot`, or `null` when it is invalid, would escape (percent-encoded
 * `..` included) or names an internal build file such as `_worker.js` or `.vite/manifest.json`.
 */
export function staticPathResolve(clientRoot: string, subpath: string): string | null {
  let decoded: string
  try {
    decoded = decodeURIComponent(subpath)
  } catch {
    return null
  }
  const path = resolve(clientRoot, `.${decoded}`)
  const relativePath = relative(clientRoot, path)
  if (relativePath === ".." || relativePath.startsWith(`..${sep}`)) return null
  if (internalRootNames.has(relativePath.split(sep, 1)[0] ?? "")) return null
  return path
}
