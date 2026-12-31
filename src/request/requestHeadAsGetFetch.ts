import { responseHeadApply } from "../response/responseHeadApply.js"

export async function requestHeadAsGetFetch(
  request: Request,
  dispatch: (request: Request) => Response | Promise<Response>,
  maxBytes: number,
): Promise<Response> {
  const getResponse = await dispatch(new Request(request, { method: "GET" }))
  return responseHeadApply(getResponse, maxBytes)
}
