/** Session-specific reads from optional DSH Host services. */
import { liveMessages } from './history.js';
import { messagesOfLog } from './session-lookup.js';
import { fileKnowledgeStore } from './workspace-knowledge.js';
/** Read services on demand: an optional service can appear after the plugin mounts. */
export function hostSessions(service) {
    const sessions = () => service('sessions');
    const conversationModel = (sessionId) => {
        const registry = service('sessions');
        const projections = service('sessionProjections');
        if (typeof registry?.get !== 'function' || typeof projections?.stateOf !== 'function')
            return undefined;
        try {
            const session = registry.get(sessionId);
            if (session === undefined)
                return undefined;
            const state = projections.stateOf(session, 'modelSelection');
            return state?.pending ?? state?.lastUsed ?? undefined;
        }
        catch {
            return undefined;
        }
    };
    /** Lookups can see the whole log before compaction; use live messages if the query fails. */
    async function sessionMessages(sessionId) {
        const query = service('sessionQuery');
        if (typeof query?.readSession === 'function') {
            try {
                return messagesOfLog((await query.readSession(sessionId)).events);
            }
            catch { /* fall back to the live session */ }
        }
        return liveMessages(sessions(), sessionId);
    }
    function knowledge(sessionId) {
        const registry = service('sessions');
        try {
            // The creation directory is stable even when an agent changes directory.
            const root = registry?.get?.(sessionId)?.header?.cwd;
            return typeof root === 'string' && root !== '' ? fileKnowledgeStore(root) : undefined;
        }
        catch {
            return undefined;
        }
    }
    return { sessions, conversationModel, sessionMessages, knowledge };
}
//# sourceMappingURL=host-sessions.js.map