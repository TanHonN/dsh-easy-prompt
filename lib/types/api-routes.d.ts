/** Wire paths shared by the Host and the browser, without runtime-specific dependencies. */
export declare const PLUGIN_ID = "dsh-easy-prompt";
export declare const API_PREFIX = "/dsh-easy-prompt/api";
/** Identifies our composer-replacing questions in the host's pending interaction snapshot. */
export declare const NATIVE_QUESTION_ID_PREFIX = "dsh-easy-prompt-native-";
/** A private, per-page routing key. It does not grant any Host permissions. */
export declare function isRefineClientId(value: unknown): value is string;
export declare const POST: Readonly<{
    improve: "improve";
    inspiration: "inspiration";
}>;
export type PostEndpoint = typeof POST[keyof typeof POST];
/** Reuse prompts at this point in the conversation, or request additional ones. */
export declare const INSPIRATION_REQUEST: Readonly<{
    get: "get";
    more: "more";
}>;
export type InspirationRequest = typeof INSPIRATION_REQUEST[keyof typeof INSPIRATION_REQUEST];
export declare function apiPath(endpoint: PostEndpoint | 'config'): string;
