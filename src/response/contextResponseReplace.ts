import type { Context } from "hono"

export function contextResponseReplace(c: Context, response: Response): void {
  c.res = undefined
  c.res = response
}
