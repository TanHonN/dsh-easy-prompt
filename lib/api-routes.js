/** Wire paths shared by the Host and the browser, without runtime-specific dependencies. */
export const PLUGIN_ID = 'dsh-smarter-prompt';
export const API_PREFIX = `/${PLUGIN_ID}/api`;
export const POST = Object.freeze({
    improve: 'improve', stardea: 'stardea', answer: 'answer', cancel: 'cancel', suggest: 'suggest',
});
/** Reuse suggestions at this point in the conversation, or request additional ones. */
export const SUGGEST_REQUEST = Object.freeze({ get: 'get', more: 'more' });
export function apiPath(endpoint) {
    return `${API_PREFIX}/${endpoint}`;
}
//# sourceMappingURL=api-routes.js.map