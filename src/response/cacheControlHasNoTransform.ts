/** Reports whether a `Cache-Control` header value contains the `no-transform` directive. */
export function cacheControlHasNoTransform(value: string): boolean {
  return value.split(",").some((directive) => directive.trim().toLowerCase() === "no-transform")
}
