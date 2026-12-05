/** Session-specific reads from optional DSH Host services. */
import { type SessionsFace } from './history.js';
import { type KnowledgeStore } from './workspace-knowledge.js';
/** Read services on demand: an optional service can appear after the plugin mounts. */
export declare function hostSessions(service: (name: string) => unknown): {
    sessions: () => SessionsFace | undefined;
    conversationModel: (sessionId: string) => import("./llm-call.js").RouteSources["conversation"];
    sessionMessages: (sessionId: string) => Promise<unknown>;
    knowledge: (sessionId: string) => KnowledgeStore | undefined;
};
