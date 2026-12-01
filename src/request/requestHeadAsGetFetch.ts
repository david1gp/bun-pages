import { responseHeadApply } from "../response/responseHeadApply.js"

/**
 * Answers a HEAD request with the HEAD form of the response its GET copy gets. The copy (same URL, headers and
 * signal) goes through `dispatch`, the app's routing, so project routes, SSR and static files all see GET and
 * frameworks that strip HEAD bodies still render the page. `responseHeadApply` keeps the GET headers and length and
 * drops the body.
 */
export async function requestHeadAsGetFetch(
  request: Request,
  dispatch: (request: Request) => Response | Promise<Response>,
  maxBytes: number,
): Promise<Response> {
  const getResponse = await dispatch(new Request(request, { method: "GET" }))
  return responseHeadApply(getResponse, maxBytes)
}
