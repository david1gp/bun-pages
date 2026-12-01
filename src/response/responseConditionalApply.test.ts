import { describe, expect, test } from "bun:test"
import { responseConditionalApply } from "./responseConditionalApply.js"

const lastModified = "Wed, 21 Oct 2015 07:28:00 GMT"

function responseCreate(): Response {
  return new Response("<html>page</html>", {
    headers: { "Content-Type": "text/html", ETag: 'W/"abc"', "Last-Modified": lastModified },
  })
}

function requestCreate(headers: Record<string, string>): Request {
  return new Request("https://example.de/page", { headers })
}

describe("responseConditionalApply", () => {
  test("returns 304 when If-None-Match matches the etag", async () => {
    const applied = await responseConditionalApply(requestCreate({ "If-None-Match": 'W/"abc"' }), responseCreate())
    expect(applied.status).toBe(304)
    expect(await applied.text()).toBe("")
  })

  test("returns the full response when If-None-Match does not match", async () => {
    const applied = await responseConditionalApply(requestCreate({ "If-None-Match": 'W/"other"' }), responseCreate())
    expect(applied.status).toBe(200)
    expect(await applied.text()).toBe("<html>page</html>")
  })

  test("returns 304 for * and for a matching item in a list", async () => {
    expect((await responseConditionalApply(requestCreate({ "If-None-Match": "*" }), responseCreate())).status).toBe(304)
    expect(
      (await responseConditionalApply(requestCreate({ "If-None-Match": '"x", W/"abc"' }), responseCreate())).status,
    ).toBe(304)
  })

  test("uses If-Modified-Since only when If-None-Match is absent", async () => {
    const notChanged = await responseConditionalApply(
      requestCreate({ "If-Modified-Since": lastModified }),
      responseCreate(),
    )
    expect(notChanged.status).toBe(304)
    const newer = await responseConditionalApply(
      requestCreate({ "If-Modified-Since": "Thu, 01 Jan 2099 00:00:00 GMT" }),
      responseCreate(),
    )
    expect(newer.status).toBe(304)
    const older = await responseConditionalApply(
      requestCreate({ "If-Modified-Since": "Mon, 01 Jan 2001 00:00:00 GMT" }),
      responseCreate(),
    )
    expect(older.status).toBe(200)
    const ignored = await responseConditionalApply(
      requestCreate({ "If-None-Match": 'W/"other"', "If-Modified-Since": lastModified }),
      responseCreate(),
    )
    expect(ignored.status).toBe(200)
  })

  test("ignores If-Modified-Since without Last-Modified or with an invalid date", async () => {
    const noLastModified = new Response("x", { headers: { "Content-Type": "text/plain" } })
    expect(
      (await responseConditionalApply(requestCreate({ "If-Modified-Since": lastModified }), noLastModified)).status,
    ).toBe(200)
    expect(
      (await responseConditionalApply(requestCreate({ "If-Modified-Since": "not a date" }), responseCreate())).status,
    ).toBe(200)
  })
})
