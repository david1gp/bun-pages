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
    let completed = false
    await serverShutdown(
      {
        stop: (force) => {
          calls.push(force)
          return force
            ? new Promise<void>((resolve) =>
                setTimeout(() => {
                  completed = true
                  resolve()
                }, 5),
              )
            : new Promise<void>(() => {})
        },
      },
      5,
    )
    expect(calls).toEqual([undefined, true])
    expect(completed).toBe(true)
  })
})
