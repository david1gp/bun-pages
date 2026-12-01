import type { BodyReadResult } from "./BodyReadResult.js"

/**
 * Reads a body up to `maxBytes`. A body that ends within the limit resolves with its bytes. A body that exceeds it
 * resolves with a stream that replays the bytes already read and then continues the original reader, so nothing is
 * lost and cancelling the stream cancels the original body.
 */
export async function bodyReadUpTo(body: ReadableStream<Uint8Array>, maxBytes: number): Promise<BodyReadResult> {
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return { complete: true, bytes: bytesConcat(chunks, total) }
    total += value.byteLength
    chunks.push(value)
    if (total > maxBytes) {
      return {
        complete: false,
        stream: overflowStreamCreate(
          chunks,
          () => reader.read(),
          (reason) => reader.cancel(reason),
        ),
      }
    }
  }
}

function bytesConcat(chunks: readonly Uint8Array[], total: number): Uint8Array {
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

function overflowStreamCreate(
  buffered: Uint8Array[],
  read: () => Promise<{ done: boolean; value?: Uint8Array }>,
  cancel: (reason: unknown) => Promise<void>,
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = buffered.shift()
      if (next !== undefined) {
        controller.enqueue(next)
        return
      }
      const { done, value } = await read()
      if (done || value === undefined) {
        controller.close()
        return
      }
      controller.enqueue(value)
    },
    cancel,
  })
}
