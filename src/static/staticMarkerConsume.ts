import type { StaticMarker } from "../response/StaticMarker.js"
import { staticMarkerPending } from "./staticMarkerPending.js"

/** Removes and returns the marker for an id; `null` for an unknown, forged or already consumed id. */
export function staticMarkerConsume(id: string): StaticMarker | null {
  const marker = staticMarkerPending.get(id) ?? null
  staticMarkerPending.delete(id)
  return marker
}
