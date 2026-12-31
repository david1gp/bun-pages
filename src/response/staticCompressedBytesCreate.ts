import { staticFileVersion } from "../static/staticFileVersion.js"
import { bodyCompress } from "./bodyCompress.js"
import type { CompressionProfile } from "./CompressionProfile.js"
import type { ResponseEncoding } from "./ResponseEncoding.js"

const staticCompressMaxBytes = 32 * 1024 * 1024
const staticLargeBytes = 4 * 1024 * 1024

export async function staticCompressedBytesCreate(
  path: string,
  version: string,
  encoding: ResponseEncoding,
  minBytes: number,
): Promise<Uint8Array | null> {
  const file = Bun.file(path)
  if (file.size < minBytes || file.size > staticCompressMaxBytes) return null
  const profile: CompressionProfile = file.size > staticLargeBytes ? "static-large" : "static"
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (staticFileVersion(Bun.file(path)) !== version) return null
  return bodyCompress(bytes, encoding, profile)
}
