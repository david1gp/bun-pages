import type { StaticMarker } from "../response/StaticMarker.js"
import { staticMarkerPending } from "./staticMarkerPending.js"

/** Most markers waiting for the compression layer. Each is consumed within its own request, so this is never reached in practice. */
const maxPending = 10_000

/** Stores a static marker under a fresh random id and returns the id for the header value. */
export function staticMarkerRegister(marker: StaticMarker): string {
  if (staticMarkerPending.size >= maxPending) {
    const oldest = staticMarkerPending.keys().next().value
    if (oldest !== undefined) staticMarkerPending.delete(oldest)
  }
  const id = crypto.randomUUID()
  staticMarkerPending.set(id, marker)
  return id
}
