/**
 * `static`: compressed once and cached (slow, strongest levels). `static-large`: static files above 4 MiB use
 * brotli quality 9 to bound initial compression cost. `dynamic`: compressed per request (fast
 * levels).
 */
export type CompressionProfile = "static" | "static-large" | "dynamic"
