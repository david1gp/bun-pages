import type { StaticMarker } from "../response/StaticMarker.js"

/** Static markers awaiting the compression layer, keyed by the random id carried in the marker header. */
export const staticMarkerPending = new Map<string, StaticMarker>()
