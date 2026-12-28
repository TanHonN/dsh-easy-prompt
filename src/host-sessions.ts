/** Session-specific reads from optional DSH Host services. */
import type { SessionsFace } from './history.js'
import type { ImproveDeps } from './orchestrate.js'
import { messagesOfLog, type TranscriptRead } from './session-lookup.js'

type ConversationModel = NonNullable<ImproveDeps['conversationModel']>

/** Read services on demand: an optional service can appear after the plugin mounts. */
export function hostSessions(service: (name: string) => unknown) {
  const sessions = (): SessionsFace | undefined => service('sessions') as SessionsFace | undefined

  const conversationModel: ConversationModel = (sessionId) => {
    const registry = service('sessions') as { get?: (id: string) => unknown } | undefined
    const projections = service('sessionProjections') as { stateOf?: (session: unknown, key: string) => unknown } | undefined
    if (typeof registry?.get !== 'function' || typeof projections?.stateOf !== 'function') return undefined
    try {
      const session = registry.get(sessionId)
      if (session === undefined) return undefined
      // Prefer the pending pick to the route used by the previous request.
      type Selection = ReturnType<ConversationModel>
      const state = projections.stateOf(session, 'modelSelection') as
        { pending?: Selection | null; lastUsed?: Selection | null } | undefined
      return state?.pending ?? state?.lastUsed ?? undefined
    } catch {
      return undefined
    }
  }

  /** Use the full log if available. After a failed log read, the live view is only a fallback. */
  async function sessionMessages(sessionId: string, signal?: AbortSignal): Promise<TranscriptRead> {
    signal?.throwIfAborted()
    const query = service('sessionQuery') as { readSession?: (id: string) => Promise<{ events?: unknown }> } | undefined
    const hasLog = typeof query?.readSession === 'function'
    if (typeof query?.readSession === 'function') {
      try {
        const events = (await query.readSession(sessionId)).events
        signal?.throwIfAborted()
        if (Array.isArray(events)) return { messages: messagesOfLog(events), source: 'log' }
      } catch { /* fall back to the live session */ }
    }
    signal?.throwIfAborted()
    const messages = sessions()?.get(sessionId)?.deriveMessages?.()
    return { messages, source: !hasLog && Array.isArray(messages) ? 'live' : undefined }
  }

  return { sessions, conversationModel, sessionMessages }
}
