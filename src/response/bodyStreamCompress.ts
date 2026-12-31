import { Readable, type Transform } from "node:stream"
import { constants, createBrotliCompress, createGzip, createZstdCompress, type Zlib } from "node:zlib"
import { compressionLevelOf } from "./compressionLevelOf.js"
import type { ResponseEncoding } from "./ResponseEncoding.js"

type Compressor = Transform & Zlib

type ChunkReader = {
  read(): Promise<{ done: boolean; value?: Uint8Array }>
  cancel(reason?: unknown): Promise<void>
}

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
