/** Internal hint set by static file responses so compression can cache by file: resolved path and file version. */
export type StaticMarker = {
  readonly path: string
  readonly version: string
}
