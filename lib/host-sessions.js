import { messagesOfLog } from './session-lookup.js';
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
    /** Use the full log if available. After a failed log read, the live view is only a fallback. */
    async function sessionMessages(sessionId, signal) {
        signal?.throwIfAborted();
        const query = service('sessionQuery');
        const hasLog = typeof query?.readSession === 'function';
        if (typeof query?.readSession === 'function') {
            try {
                const events = (await query.readSession(sessionId)).events;
                signal?.throwIfAborted();
                if (Array.isArray(events))
                    return { messages: messagesOfLog(events), source: 'log' };
            }
            catch { /* fall back to the live session */ }
        }
        signal?.throwIfAborted();
        const messages = sessions()?.get(sessionId)?.deriveMessages?.();
        return { messages, source: !hasLog && Array.isArray(messages) ? 'live' : undefined };
    }
    return { sessions, conversationModel, sessionMessages };
}
//# sourceMappingURL=host-sessions.js.map