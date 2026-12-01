import { describe, expect, test } from "bun:test"
import { responseNotModifiedCreate } from "./responseNotModifiedCreate.js"

describe("responseNotModifiedCreate", () => {
  test("keeps validators, cache and cookie headers and drops representation headers", async () => {
    const response = new Response("body", {
      headers: [
        ["Content-Type", "text/html"],
        ["Content-Length", "4"],
        ["Content-Encoding", "br"],
        ["ETag", 'W/"abc"'],
        ["Last-Modified", "Wed, 21 Oct 2015 07:28:00 GMT"],
        ["Cache-Control", "public, max-age=0"],
        ["X-Robots-Tag", "noindex"],
        ["Vary", "Accept-Encoding"],
        ["Set-Cookie", "a=1; Path=/"],
        ["Set-Cookie", "b=2; Path=/"],
      ],
    })
    const notModified = responseNotModifiedCreate(response)
    expect(notModified.status).toBe(304)
    expect(await notModified.text()).toBe("")
    expect(notModified.headers.get("ETag")).toBe('W/"abc"')
    expect(notModified.headers.get("Last-Modified")).toBe("Wed, 21 Oct 2015 07:28:00 GMT")
    expect(notModified.headers.get("Cache-Control")).toBe("public, max-age=0")
    expect(notModified.headers.get("X-Robots-Tag")).toBe("noindex")
    expect(notModified.headers.get("Vary")).toBe("Accept-Encoding")
    expect(notModified.headers.get("Content-Type")).toBeNull()
    expect(notModified.headers.get("Content-Length")).toBeNull()
    expect(notModified.headers.get("Content-Encoding")).toBeNull()
    expect(notModified.headers.getSetCookie()).toEqual(["a=1; Path=/", "b=2; Path=/"])
  })
})
