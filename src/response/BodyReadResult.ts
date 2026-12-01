/**
 * A body read up to a byte limit: the complete bytes when the body ends within the limit, otherwise a stream that
 * replays the bytes already read and then continues the original body.
 */
export type BodyReadResult =
  | { readonly complete: true; readonly bytes: Uint8Array }
  | { readonly complete: false; readonly stream: ReadableStream<Uint8Array> }
