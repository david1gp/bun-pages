export type HttpHeaderRule = {
  readonly path: string
  readonly headers: Readonly<Record<string, string>>
}
