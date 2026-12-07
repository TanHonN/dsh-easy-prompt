/** Session-specific reads from optional DSH Host services. */
import { liveMessages, type SessionsFace } from './history.js'
import type { ImproveDeps } from './orchestrate.js'
import { messagesOfLog } from './session-lookup.js'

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

  /** Lookups can see the whole log before compaction; use live messages if the query fails. */
  async function sessionMessages(sessionId: string): Promise<unknown> {
    const query = service('sessionQuery') as { readSession?: (id: string) => Promise<{ events?: unknown }> } | undefined
    if (typeof query?.readSession === 'function') {
      try {
        return messagesOfLog((await query.readSession(sessionId)).events)
      } catch { /* fall back to the live session */ }
    }
    return liveMessages(sessions(), sessionId)
  }

  return { sessions, conversationModel, sessionMessages }
}
