import { describe, expect, test } from "bun:test"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { bunPagesCreate } from "../bunPagesCreate.js"

const html = "<!doctype html><p>" + "lorem ipsum ".repeat(400) + "</p>"
const htmlBytes = new TextEncoder().encode(html).byteLength
const htmlHeaders = { "Content-Type": "text/html; charset=utf-8" }

/**
 * Mimics a framework SSR handler (TanStack Start `createStartHandler`): a HEAD request gets its body stripped by the
 * handler itself, so bun-pages only ever sees `new Response(null)` unless it renders the request as GET.
 */
function stripsHeadBodies(seen: string[]) {
  return (request: Request): Response => {
    seen.push(request.method)
    if (request.method === "HEAD") return new Response(null, { headers: htmlHeaders })
    return new Response(html, { headers: htmlHeaders })
  }
}

function clientRoot(): string {
  return mkdtempSync(join(tmpdir(), "bun-pages-ssr-head-"))
}

describe("HEAD through an SSR handler that strips HEAD bodies", () => {
  test("HEAD gets the GET Content-Length and ETag, and the handler saw GET", async () => {
    const seen: string[] = []
    const app = bunPagesCreate({
      clientRoot: clientRoot(),
      responseOptimize: { etag: "all" },
      ssrFetch: stripsHeadBodies(seen),
    })
    const get = await app.request("https://example.de/page")
    expect(await get.text()).toBe(html)
    expect(get.headers.get("ETag")).toMatch(/^W\//)
    const head = await app.request("https://example.de/page", { method: "HEAD" })
    expect(head.status).toBe(200)
    expect(head.headers.get("Content-Length")).toBe(String(htmlBytes))
    expect(head.headers.get("ETag")).toBe(get.headers.get("ETag"))
    expect(await head.text()).toBe("")
    expect(seen).toEqual(["GET", "GET"])
  })

  test("HEAD keeps request headers such as Cookie and Accept-Encoding for the handler", async () => {
    const seenHeaders: Array<string | null> = []
    const app = bunPagesCreate({
      clientRoot: clientRoot(),
      ssrFetch: (request) => {
        seenHeaders.push(request.headers.get("cookie"))
        return new Response(html, { headers: htmlHeaders })
      },
    })
    await app.request("https://example.de/page", { method: "HEAD", headers: { Cookie: "lang=de" } })
    expect(seenHeaders).toEqual(["lang=de"])
  })

  test("HEAD through a project route that strips HEAD bodies gets the GET headers and length, and the route saw GET", async () => {
    const seen: string[] = []
    const xml = "<urlset>" + "<url><loc>https://example.de/a</loc></url>".repeat(200) + "</urlset>"
    const app = bunPagesCreate({
      clientRoot: clientRoot(),
      ssrFetch: () => new Response("gone", { status: 404 }),
      routes: (routes) => {
        routes.get("/sitemap.xml", (c) => {
          seen.push(c.req.method)
          // Mimics a framework handler: it drops the body of a HEAD request.
          if (c.req.method === "HEAD") return new Response(null, { headers: { "Content-Type": "application/xml" } })
          return new Response(xml, { headers: { "Content-Type": "application/xml" } })
        })
      },
    })
    const get = await app.request("https://example.de/sitemap.xml")
    const getBytes = new TextEncoder().encode(xml).byteLength
    expect(await get.text()).toBe(xml)
    const head = await app.request("https://example.de/sitemap.xml", { method: "HEAD" })
    expect(head.status).toBe(200)
    expect(head.headers.get("Content-Type")).toBe("application/xml")
    expect(head.headers.get("Content-Length")).toBe(String(getBytes))
    expect(head.headers.get("ETag")).toBe(get.headers.get("ETag"))
    expect(await head.text()).toBe("")
    expect(seen).toEqual(["GET", "GET"])
  })

  test("responseOptimize false keeps the HEAD request for the handler", async () => {
    const seen: string[] = []
    const app = bunPagesCreate({
      clientRoot: clientRoot(),
      responseOptimize: false,
      ssrFetch: stripsHeadBodies(seen),
    })
    const head = await app.request("https://example.de/page", { method: "HEAD" })
    expect(head.status).toBe(200)
    expect(seen).toEqual(["HEAD"])
  })
})
