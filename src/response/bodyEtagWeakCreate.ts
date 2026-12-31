export function bodyEtagWeakCreate(bytes: Uint8Array): string {
  return `W/"${Bun.hash(bytes).toString(16)}"`
}
