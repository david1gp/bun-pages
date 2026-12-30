import { describe, expect, test } from "bun:test"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { bunPagesCreate } from "../bunPagesCreate.js"

const revalidate = "public, max-age=0, must-revalidate"
const immutable = "public, max-age=31556952, immutable"

function appCreate(applyTo: "static" | "all", cacheControl: string, htmlCacheControl?: false) {
  const clientRoot = mkdtempSync(join(tmpdir(), "bun-pages-404-cache-"))
  writeFileSync(join(clientRoot, "404.html"), "missing")
  return bunPagesCreate({
    clientRoot,
    htmlCacheControl,
    headerRulesApplyTo: applyTo,
    headerRules: [
      {
        path: "/assets/*",
        headers: {
          "cache-control": cacheControl,
          "CDN-Cache-Control": "max-age=600",
          "Cloudflare-CDN-Cache-Control": "max-age=900",
        },
      },
    ],
  })
}

describe("header rules on a 404", () => {
  test.each(["static", "all"] as const)("a missing immutable asset is revalidated (%s mode)", async (applyTo) => {
    for (const htmlCacheControl of [undefined, false] as const) {
      const response = await appCreate(applyTo, immutable, htmlCacheControl).request("/assets/nope.js")
      expect(response.status).toBe(404)
      expect(response.headers.get("Cache-Control")).toBe(revalidate)
      expect(response.headers.get("CDN-Cache-Control")).toBeNull()
      expect(response.headers.get("Cloudflare-CDN-Cache-Control")).toBeNull()
    }
  })

  test("the plain-text 404 is revalidated too when rules apply to all responses", async () => {
    const app = bunPagesCreate({
      clientRoot: mkdtempSync(join(tmpdir(), "bun-pages-404-plain-")),
      headerRulesApplyTo: "all",
      headerRules: [{ path: "/*", headers: { "Cache-Control": immutable } }],
    })
    const response = await app.request("/assets/nope.js")
    expect(response.status).toBe(404)
    expect(response.headers.get("Cache-Control")).toBe(revalidate)
  })

  test.each(["no-store", "public, max-age=30"])("a %s rule is kept with its CDN headers", async (cacheControl) => {
    for (const applyTo of ["static", "all"] as const) {
      const response = await appCreate(applyTo, cacheControl).request("/assets/nope.js")
      expect(response.status).toBe(404)
      expect(response.headers.get("Cache-Control")).toBe(cacheControl)
      expect(response.headers.get("CDN-Cache-Control")).toBe("max-age=600")
    }
  })
})
