import { describe, expect, test } from "bun:test"
import { serverShutdown } from "./serverShutdown.js"

describe("serverShutdown", () => {
  test("does not force a completed drain", async () => {
    const calls: (boolean | undefined)[] = []
    await serverShutdown(
      {
        stop: async (force) => {
          calls.push(force)
        },
      },
      20,
    )
    expect(calls).toEqual([undefined])
  })

  test("forces connections closed when the drain exceeds its deadline", async () => {
    const calls: (boolean | undefined)[] = []
    await serverShutdown(
      {
        stop: (force) => {
          calls.push(force)
          return force ? Promise.resolve() : new Promise<void>(() => {})
        },
      },
      5,
    )
    expect(calls).toEqual([undefined, true])
  })
})
