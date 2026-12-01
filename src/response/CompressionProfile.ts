/**
 * `static`: compressed once and cached (slow, strongest levels). `static-large`: static files above 1 MiB, where
 * brotli quality 11 costs seconds of CPU for almost no gain, so brotli uses 9. `dynamic`: compressed per request (fast
 * levels).
 */
export type CompressionProfile = "static" | "static-large" | "dynamic"
