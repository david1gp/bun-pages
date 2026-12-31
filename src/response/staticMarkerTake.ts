import type { Context } from "hono"
import { staticMarkerConsume } from "../static/staticMarkerConsume.js"
import { staticMarkerHeaderName } from "../static/staticMarkerHeaderName.js"
import { contextResponseReplace } from "./contextResponseReplace.js"
import { responseHeaderDelete } from "./responseHeaderDelete.js"
import type { StaticMarker } from "./StaticMarker.js"

export function staticMarkerTake(c: Context): StaticMarker | null {
  const id = c.res.headers.get(staticMarkerHeaderName)
  if (id === null) return null
  contextResponseReplace(c, responseHeaderDelete(c.res, staticMarkerHeaderName))
  return staticMarkerConsume(id)
}
