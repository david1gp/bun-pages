/**
 * What the origin does with ETags: `off` sends none and answers no 304; `static` adds file validators and answers 304 for
 * any response that already has an ETag; `all` also buffers dynamic 200 bodies to hash them.
 */
export type EtagMode = "off" | "static" | "all"
