/** Session-specific reads from optional DSH Host services. */
import type { SessionsFace } from './history.js';
import { type TranscriptRead } from './session-lookup.js';
/** Read services on demand: an optional service can appear after the plugin mounts. */
export declare function hostSessions(service: (name: string) => unknown): {
    sessions: () => SessionsFace | undefined;
    conversationModel: (sessionId: string) => import("./llm-call.js").RouteSources["conversation"];
    sessionMessages: (sessionId: string, signal?: AbortSignal) => Promise<TranscriptRead>;
};
