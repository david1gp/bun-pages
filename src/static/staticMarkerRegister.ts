import type { StaticMarker } from "../response/StaticMarker.js"
import { staticMarkerPending } from "./staticMarkerPending.js"

const maxPending = 10_000

export function staticMarkerRegister(marker: StaticMarker): string {
  if (staticMarkerPending.size >= maxPending) {
    const oldest = staticMarkerPending.keys().next().value
    if (oldest !== undefined) staticMarkerPending.delete(oldest)
  }
  const id = crypto.randomUUID()
  staticMarkerPending.set(id, marker)
  return id
}
