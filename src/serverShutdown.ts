const shutdownTimeoutMs = 10_000

type StoppableServer = { stop: (force?: boolean) => Promise<void> }

/** Drain connections until the deadline, then close any remaining connections. */
export async function serverShutdown(server: StoppableServer, timeoutMs = shutdownTimeoutMs): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const drained = await Promise.race([
      server.stop().then(
        () => true,
        (error: unknown) => {
          console.error("[bun-pages] graceful shutdown failed", error)
          return false
        },
      ),
      new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs)
      }),
    ])
    if (!drained)
      await server.stop(true).catch((error: unknown) => console.error("[bun-pages] forced shutdown failed", error))
  } finally {
    clearTimeout(timer)
  }
}
