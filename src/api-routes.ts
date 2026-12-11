/** Wire paths shared by the Host and the browser, without runtime-specific dependencies. */
export const PLUGIN_ID = 'dsh-easy-prompt'
export const API_PREFIX = `/${PLUGIN_ID}/api`
export const POST = Object.freeze({
  improve: 'improve', completion: 'completion', answer: 'answer', cancel: 'cancel', inspiration: 'inspiration',
})
export type PostEndpoint = typeof POST[keyof typeof POST]

/** Reuse prompts at this point in the conversation, or request additional ones. */
export const INSPIRATION_REQUEST = Object.freeze({ get: 'get', more: 'more' })
export type InspirationRequest = typeof INSPIRATION_REQUEST[keyof typeof INSPIRATION_REQUEST]

export function apiPath(endpoint: PostEndpoint | 'config'): string {
  return `${API_PREFIX}/${endpoint}`
}
