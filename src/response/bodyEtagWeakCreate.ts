/** Weak ETag for a response body: `W/"<Bun.hash hex>"`. */
export function bodyEtagWeakCreate(bytes: Uint8Array): string {
  return `W/"${Bun.hash(bytes).toString(16)}"`
}
