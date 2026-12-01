import { describe, expect, test } from "bun:test"
import { requestHeadAsGetFetch } from "./requestHeadAsGetFetch.js"

describe("requestHeadAsGetFetch", () => {
  test("dispatches a GET copy with the same URL, headers and signal, and answers HEAD from its response", async () => {
    const controller = new AbortController()
    const seen: Request[] = []
    const head = new Request("https://example.de/page?x=1", {
      method: "HEAD",
      headers: { Cookie: "session=abc", "Accept-Encoding": "br" },
      signal: controller.signal,
    })
    const response = await requestHeadAsGetFetch(
      head,
      (request) => {
        seen.push(request)
        return new Response("<p>page</p>", { headers: { "Content-Type": "text/html" } })
      },
      1024,
    )
    expect(seen.length).toBe(1)
    expect(seen[0]?.method).toBe("GET")
    expect(seen[0]?.url).toBe("https://example.de/page?x=1")
    expect(seen[0]?.headers.get("Cookie")).toBe("session=abc")
    expect(seen[0]?.headers.get("Accept-Encoding")).toBe("br")
    expect(seen[0]?.signal.aborted).toBe(false)
    controller.abort()
    expect(seen[0]?.signal.aborted).toBe(true)
    expect(response.headers.get("Content-Type")).toBe("text/html")
    expect(response.headers.get("Content-Length")).toBe("11")
    expect(await response.text()).toBe("")
  })
})
