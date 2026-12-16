/**
 * The host routes the client calls. Every route takes a JSON `POST` and answers HTTP 200
 * with JSON, so one request helper serves them all.
 *
 * @module dsh-easy-prompt/client/api
 */

import { POST, apiPath, type PostEndpoint } from '../api-routes.js'
import type { Meta } from './store.js'

/**
 * Union of the fields the routes answer with; which ones are present depends on the route
 * and the outcome. Untrusted: callers check every field they read.
 */
export interface ApiResponse {
  ok?: boolean
  code?: string
  message?: string
  text?: string
  meta?: Meta
  /** `/inspiration`: every prompt made for the conversation's current point. */
  prompts?: unknown
  /** `/inspiration`: identity of that point; a new agent reply changes it. */
  key?: unknown
}

/**
 * POST one JSON body to a plugin route.
 *
 * @param endpoint - the route.
 * @param body - the request body, serialized as JSON.
 * @param signal - aborts the request.
 * @returns the parsed response body.
 * @throws on network failure, abort (see {@link isAbort}) or a body that is not JSON.
 */
export async function postJson(endpoint: PostEndpoint, body: unknown, signal?: AbortSignal): Promise<ApiResponse> {
  const response = await fetch(apiPath(endpoint), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  return (await response.json()) as ApiResponse
}

// Keep no identity in localStorage: two tabs on the same origin need distinct keys.
// getRandomValues also works on non-HTTPS origins, unlike crypto.randomUUID().
let refineClientId: string | undefined

export function postImprove(body: object, signal: AbortSignal): Promise<ApiResponse> {
  if (refineClientId === undefined && typeof globalThis.crypto?.getRandomValues === 'function') {
    refineClientId = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
  }
  return postJson(POST.improve, refineClientId !== undefined ? { ...body, clientId: refineClientId } : body, signal)
}

/** Whether a rejected request was aborted through its signal. */
export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}
