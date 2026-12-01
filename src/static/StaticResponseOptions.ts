/**
 * What a file-backed static response carries. `validators`: weak ETag and Last-Modified. `marker`: the internal static
 * marker that lets the compression layer cache by file (set only when compression is on; always stripped).
 */
export type StaticResponseOptions = {
  readonly validators: boolean
  readonly marker: boolean
}
