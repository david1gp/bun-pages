export type HttpRedirectRule = {
  readonly from: string
  readonly to: string
  readonly status?: 200 | 301 | 302 | 307 | 308
  readonly host?: string
}
