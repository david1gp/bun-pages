import type { Context } from "hono"
import { staticMarkerConsume } from "../static/staticMarkerConsume.js"
import { staticMarkerHeaderName } from "../static/staticMarkerHeaderName.js"
import { contextResponseReplace } from "./contextResponseReplace.js"
import { responseHeaderDelete } from "./responseHeaderDelete.js"
import type { StaticMarker } from "./StaticMarker.js"

/**
 * Strips the internal static marker from `c.res` (always, so it never reaches the client) and returns the marker it
 * named, or `null` when there is none or the id is unknown.
 */
export function staticMarkerTake(c: Context): StaticMarker | null {
  const id = c.res.headers.get(staticMarkerHeaderName)
  if (id === null) return null
  contextResponseReplace(c, responseHeaderDelete(c.res, staticMarkerHeaderName))
  return staticMarkerConsume(id)
}
