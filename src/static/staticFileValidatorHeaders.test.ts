import { describe, expect, test } from "bun:test"
import { mkdtempSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { staticFileValidatorHeaders } from "./staticFileValidatorHeaders.js"

describe("staticFileValidatorHeaders", () => {
  test("derives a weak etag from size and mtime and a Last-Modified date", () => {
    const path = join(mkdtempSync(join(tmpdir(), "bun-pages-validator-")), "app.js")
    writeFileSync(path, "console.log(1)")
    utimesSync(path, new Date("2020-01-01T00:00:00Z"), new Date("2020-01-01T00:00:00Z"))
    const headers = staticFileValidatorHeaders(Bun.file(path))
    const modified = Date.parse("2020-01-01T00:00:00Z")
    expect(headers.ETag).toBe(`W/"${(14).toString(16)}-${modified.toString(16)}"`)
    expect(headers["Last-Modified"]).toBe("Wed, 01 Jan 2020 00:00:00 GMT")
  })
})
