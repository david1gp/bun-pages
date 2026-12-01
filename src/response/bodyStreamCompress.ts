import { Readable, type Transform } from "node:stream"
import { constants, createBrotliCompress, createGzip, createZstdCompress, type Zlib } from "node:zlib"
import { compressionLevelOf } from "./compressionLevelOf.js"
import type { ResponseEncoding } from "./ResponseEncoding.js"

/** A zlib compressor stream: a `Transform` that also exposes `flush`. */
type Compressor = Transform & Zlib

/** The part of a body reader this module uses; structural, so Node and web reader typings both fit. */
type ChunkReader = {
  read(): Promise<{ done: boolean; value?: Uint8Array }>
  cancel(reason?: unknown): Promise<void>
}

/**
 * Compresses a body as it streams (dynamic level), without buffering it. Every source chunk is flushed through the
 * compressor, so its compressed bytes reach the client when the chunk arrives instead of when the body ends. A failing
 * source or a cancelled output tears down the compressor and the source.
 */
export function bodyStreamCompress(
  body: ReadableStream<Uint8Array>,
  encoding: ResponseEncoding,
): ReadableStream<Uint8Array> {
  const compressor = compressorCreate(encoding, compressionLevelOf(encoding, "dynamic"))
  const reader = body.getReader()
  compressor.once("close", () => {
    reader.cancel().catch(() => undefined)
  })
  feedFlushed(reader, compressor, flushKindOf(encoding)).catch((error: unknown) => compressor.destroy(error as Error))
  return Readable.toWeb(compressor) as ReadableStream<Uint8Array>
}

/**
 * Writes each source chunk and flushes it. Waits for `drain` when the compressor asks for it, so output is pulled by the
 * client rather than buffered without bound. A destroyed compressor ends the loop.
 */
async function feedFlushed(reader: ChunkReader, compressor: Compressor, kind: number): Promise<void> {
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      compressor.end()
      return
    }
    if (compressor.destroyed || value === undefined) return
    compressor.write(value)
    compressor.flush(kind)
    if (compressor.writableNeedDrain) await drainOrClose(compressor)
  }
}

function drainOrClose(compressor: Compressor): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      compressor.off("drain", done)
      compressor.off("close", done)
      resolve()
    }
    compressor.on("drain", done)
    compressor.on("close", done)
  })
}

/** The zlib flush mode that emits everything written so far without ending the stream. */
function flushKindOf(encoding: ResponseEncoding): number {
  if (encoding === "zstd") return constants.ZSTD_e_flush
  if (encoding === "gzip") return constants.Z_SYNC_FLUSH
  return constants.BROTLI_OPERATION_FLUSH
}

function compressorCreate(encoding: ResponseEncoding, level: number): Compressor {
  if (encoding === "zstd") return createZstdCompress({ params: { [constants.ZSTD_c_compressionLevel]: level } })
  if (encoding === "gzip") return createGzip({ level })
  return createBrotliCompress({ params: { [constants.BROTLI_PARAM_QUALITY]: level } })
}
