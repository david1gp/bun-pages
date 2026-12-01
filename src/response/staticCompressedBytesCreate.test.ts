import { describe, expect, test } from "bun:test"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { brotliDecompressSync } from "node:zlib"
import { staticFileVersion } from "../static/staticFileVersion.js"
import { staticCompressedBytesCreate } from "./staticCompressedBytesCreate.js"

function fileCreate(name: string, content: string): string {
  const path = join(mkdtempSync(join(tmpdir(), "bun-pages-static-")), name)
  writeFileSync(path, content)
  return path
}

function versionOf(path: string): string {
  return staticFileVersion(Bun.file(path))
}

describe("staticCompressedBytesCreate", () => {
  test("a file below the minimum size is not compressed", async () => {
    const path = fileCreate("tiny.js", "a".repeat(100))
    expect(await staticCompressedBytesCreate(path, versionOf(path), "br", 1024)).toBeNull()
  })

  test("a small static file is compressed and decodable", async () => {
    const path = fileCreate("small.js", "a".repeat(5000))
    const bytes = await staticCompressedBytesCreate(path, versionOf(path), "br", 1024)
    expect(brotliDecompressSync(bytes ?? new Uint8Array()).byteLength).toBe(5000)
  })

  test("a file above 1 MiB is compressed with the large-file brotli level and round-trips", async () => {
    const content = "b".repeat(1024 * 1024 + 4096)
    const path = fileCreate("large.js", content)
    const bytes = await staticCompressedBytesCreate(path, versionOf(path), "br", 1024)
    expect(new TextDecoder().decode(brotliDecompressSync(bytes ?? new Uint8Array()))).toBe(content)
  })

  test("a file replaced after its version was taken is never cached under the old version", async () => {
    const path = fileCreate("race.js", "old".repeat(2000))
    const oldVersion = versionOf(path)
    writeFileSync(path, "new-content".repeat(900))
    expect(await staticCompressedBytesCreate(path, oldVersion, "gzip", 1024)).toBeNull()
  })

  test("a file above the static size cap is served identity", async () => {
    const path = fileCreate("huge.bin", "")
    writeFileSync(path, Buffer.alloc(33 * 1024 * 1024, 97))
    expect(await staticCompressedBytesCreate(path, versionOf(path), "gzip", 1024)).toBeNull()
  })
})
