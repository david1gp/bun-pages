/**
 * Internal header a static file response carries for the compression layer. Its value is an unguessable one-shot id
 * (see `staticMarkerRegister`), never a path, so a handler that sets this header cannot make the origin read a file.
 * The compression layer always strips it.
 */
export const staticMarkerHeaderName = "X-Bun-Pages-Static"
