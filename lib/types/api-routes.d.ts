/** Wire paths shared by the Host and the browser, without runtime-specific dependencies. */
export declare const PLUGIN_ID = "dsh-smarter-prompt";
export declare const API_PREFIX = "/dsh-smarter-prompt/api";
export declare const POST: Readonly<{
    improve: "improve";
    stardea: "stardea";
    answer: "answer";
    cancel: "cancel";
    suggest: "suggest";
}>;
export type PostEndpoint = typeof POST[keyof typeof POST];
/** Reuse suggestions at this point in the conversation, or request additional ones. */
export declare const SUGGEST_REQUEST: Readonly<{
    get: "get";
    more: "more";
}>;
export type SuggestRequest = typeof SUGGEST_REQUEST[keyof typeof SUGGEST_REQUEST];
export declare function apiPath(endpoint: PostEndpoint | 'config'): string;
