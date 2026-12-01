import type { BunFile } from "bun"

/** Version of a static file, shared by its ETag and its compression cache key: `<size hex>-<mtimeMs hex>`. */
export function staticFileVersion(file: BunFile): string {
  return `${file.size.toString(16)}-${Math.floor(file.lastModified).toString(16)}`
}
