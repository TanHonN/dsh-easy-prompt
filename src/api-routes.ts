/** Wire paths shared by the Host and the browser, without runtime-specific dependencies. */
export const PLUGIN_ID = 'dsh-easy-prompt'
export const API_PREFIX = `/${PLUGIN_ID}/api`
/** Identifies our composer-replacing questions in the host's pending interaction snapshot. */
export const NATIVE_QUESTION_ID_PREFIX = `${PLUGIN_ID}-native-`
/** A private, per-page routing key. It does not grant any Host permissions. */
export function isRefineClientId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{32}$/u.test(value)
}
export const POST = Object.freeze({
  improve: 'improve', inspiration: 'inspiration',
})
export type PostEndpoint = typeof POST[keyof typeof POST]

/** Reuse prompts at this point in the conversation, or request additional ones. */
export const INSPIRATION_REQUEST = Object.freeze({ get: 'get', more: 'more' })
export type InspirationRequest = typeof INSPIRATION_REQUEST[keyof typeof INSPIRATION_REQUEST]

export function apiPath(endpoint: PostEndpoint | 'config'): string {
  return `${API_PREFIX}/${endpoint}`
}
