/** `Cache-Control` that lets a browser keep a response but ask the origin before every reuse. */
export const cacheControlRevalidate = "public, max-age=0, must-revalidate"
