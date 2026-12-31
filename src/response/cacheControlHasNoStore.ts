export function cacheControlHasNoStore(value: string): boolean {
  return value.split(",").some((directive) => directive.trim().toLowerCase() === "no-store")
}
