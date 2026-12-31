import type { StaticMarker } from "../response/StaticMarker.js"
import { staticMarkerPending } from "./staticMarkerPending.js"

export function staticMarkerConsume(id: string): StaticMarker | null {
  const marker = staticMarkerPending.get(id) ?? null
  staticMarkerPending.delete(id)
  return marker
}
