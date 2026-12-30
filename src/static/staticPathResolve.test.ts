import { describe, expect, test } from "bun:test"
import { staticPathResolve } from "./staticPathResolve.js"

const root = "/srv/app/dist/client"

describe("staticPathResolve", () => {
  test("resolves plain subpaths under the client root", () => {
    expect(staticPathResolve(root, "/assets/app.js")).toBe(`${root}/assets/app.js`)
    expect(staticPathResolve(root, "/")).toBe(root)
  })

  test("blocks directory traversal including the percent-encoded forms", () => {
    expect(staticPathResolve(root, "/../secret.txt")).toBeNull()
    expect(staticPathResolve(root, "/..%2fsecret.txt")).toBeNull()
    expect(staticPathResolve(root, "/..%2Fsecret.txt")).toBeNull()
    expect(staticPathResolve(root, "/%2e%2e/secret.txt")).toBeNull()
    expect(staticPathResolve(root, "/%2E%2E%2Fsecret.txt")).toBeNull()
    expect(staticPathResolve(root, "/a/../../secret.txt")).toBeNull()
    expect(staticPathResolve(root, "/a/%2e%2e/%2e%2e/secret.txt")).toBeNull()
  })

  test("rejects undecodable input but allows encoded separators inside the root", () => {
    expect(staticPathResolve(root, "/%zz")).toBeNull()
    expect(staticPathResolve(root, "/a%2Fb")).toBe(`${root}/a/b`)
  })

  test("never resolves internal build files at the client root, encoded or not", () => {
    for (const path of [
      "/_worker.js",
      "/%5fworker.js",
      "/_worker.js/index.js",
      "/assets/../_worker.js",
      "//_worker.js",
      "/_headers",
      "/_redirects",
      "/_routes.json",
      "/.vite/manifest.json",
      "/%2evite%2Fmanifest.json",
    ]) {
      expect(staticPathResolve(root, path)).toBeNull()
    }
  })

  test("still resolves similar public names", () => {
    for (const path of ["/_worker.jsx", "/docs/_headers", "/.well-known/security.txt"]) {
      expect(staticPathResolve(root, path)).toBe(`${root}${path}`)
    }
  })
})
