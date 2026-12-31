import { relative, resolve, sep } from "node:path"

const internalRootNames = new Set(["_worker.js", "_headers", "_redirects", "_routes.json", ".vite"])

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
