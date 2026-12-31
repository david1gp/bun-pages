import type { BunFile } from "bun"

export function staticFileVersion(file: BunFile): string {
  return `${file.size.toString(16)}-${Math.floor(file.lastModified).toString(16)}`
}
