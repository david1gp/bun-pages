/** Reports whether a `Cache-Control` header value contains the `no-store` directive. */
export function cacheControlHasNoStore(value: string): boolean {
  return value.split(",").some((directive) => directive.trim().toLowerCase() === "no-store")
}
