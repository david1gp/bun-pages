import { describe, expect, test } from "bun:test"
import { requestSsrCreate } from "./requestSsrCreate.js"

describe("requestSsrCreate", () => {
  test("HEAD becomes GET with the same URL, headers and signal", () => {
    const controller = new AbortController()
    const head = new Request("https://example.de/page?x=1", {
      method: "HEAD",
      headers: { Cookie: "session=abc", "Accept-Encoding": "br" },
      signal: controller.signal,
    })
    const ssr = requestSsrCreate(head)
    expect(ssr.method).toBe("GET")
    expect(ssr.url).toBe("https://example.de/page?x=1")
    expect(ssr.headers.get("Cookie")).toBe("session=abc")
    expect(ssr.headers.get("Accept-Encoding")).toBe("br")
    expect(ssr.signal.aborted).toBe(false)
    controller.abort()
    expect(ssr.signal.aborted).toBe(true)
  })

  test("other methods pass through unchanged", () => {
    const get = new Request("https://example.de/page")
    expect(requestSsrCreate(get)).toBe(get)
    const post = new Request("https://example.de/page", { method: "POST", body: "a" })
    expect(requestSsrCreate(post)).toBe(post)
  })
})
