/** DSH Host entry: wire services and per-instance state to the plugin's operations. */
import z from '@deepseek-ai/schemastery'
import { MODE_VALUES, maxRatioFor, readLiveSettings, resolveConfig, type LiveSettings, type Mode, type ResolvedConfig } from './config.js'
import { improveDraft, modelFor, type ImproveDeps, type SessionsFace } from './orchestrate.js'
import type { LlmFace, Route } from './llm-call.js'
import { AnswerMemory } from './answer-memory.js'
import { readAttachments, type AttachmentServices } from './attachments.js'
import { FollowUpDesk, type Exchange } from './follow-up.js'
import { liveMessages } from './history.js'
import { NextStepBook, type NextStepsOutcome } from './next-steps.js'
import type { WebFace } from './lookups.js'
import { messagesOfLog } from './session-lookup.js'
import { isOneOf } from './settings-fields.js'
import { errorMessage } from './values.js'
import { fileKnowledgeStore, loadKnowledge, type KnowledgeStore } from './workspace-knowledge.js'
import { createHttpRoute } from './http-route.js'
import { PLUGIN_ID } from './api-routes.js'

/**
 * The slice of the Cordis host context this plugin touches.
 *
 * Declared structurally rather than imported: the built plugin then type-checks
 * against nothing but TypeScript and @types/node, so a peer-package version skew
 * can never turn into a build failure. Every member is read defensively at call
 * time anyway (see `service()` below).
 */
export interface HostContext {
  effect(fn: () => unknown | (() => void), label?: string): unknown
  on(event: string, listener: (...args: never[]) => unknown): unknown
  get(name: string): unknown
  logger?: { warn?: (message: string) => void }
}

/** Cordis plugin name. */
export const name = PLUGIN_ID

/** Required services: the model registry and the HTTP carrier. */
export const inject = ['llm', 'webServer']

export { Config } from './config.js'

/** Prefix of every host log line. */
const LOG_PREFIX = '[dsh-smarter-prompt] '

/** The slice of `ctx.attachments` (`@deepseek-ai/dsh-attachment`) this plugin uses. */
interface AttachmentStoreFace {
  readonly imageLimits?: { readonly maxMessageImageBytes?: number }
  admitPromptContent?(content: readonly unknown[]): Promise<readonly unknown[]>
  readFileStream?(ref: unknown, signal?: AbortSignal): AsyncIterable<Uint8Array>
}

/**
 * Attach the plugin.
 *
 * @param ctx - cordis context carrying `llm` and `webServer`.
 * @param rawConfig - loader-supplied configuration (all keys optional).
 */
export function apply(ctx: HostContext, rawConfig: unknown): void {
  const config: ResolvedConfig = resolveConfig(rawConfig)
  const log = ctx.logger
  // ctx.get() is the non-throwing accessor for a service outside the declared inject
  // list; reading ctx.<service> directly throws for an uninjected one.
  const service = (serviceName: string): unknown => ctx.get(serviceName)

  // Last route observed on the live waterfall: the fallback when neither the config
  // nor the default-model selection names one. Waterfall listeners MUST delegate.
  let lastRoute: Route | null = null
  ctx.on('llm/stream' as never, ((options: { provider?: string; model?: string }, next: () => unknown) => {
    if (typeof options.provider === 'string' && typeof options.model === 'string'
      && options.provider !== '' && options.model !== '') {
      lastRoute = { provider: options.provider, model: options.model }
    }
    return next()
  }) as never)

  // The model picked in one conversation: the host's durable `modelSelection` session
  // projection (`next` = pending pick, else the last request's route). Read structurally
  // and defensively — on hosts without it the route falls back to the default model.
  const conversationModel: NonNullable<ImproveDeps['conversationModel']> = (sessionId) => {
    const sessions = service('sessions') as { get?: (id: string) => unknown } | undefined
    const projections = service('sessionProjections') as { stateOf?: (session: unknown, key: string) => unknown } | undefined
    if (typeof sessions?.get !== 'function' || typeof projections?.stateOf !== 'function') return undefined
    try {
      const session = sessions.get(sessionId)
      if (session === undefined) return undefined
      type Selection = ReturnType<NonNullable<ImproveDeps['conversationModel']>>
      const state = projections.stateOf(session, 'modelSelection') as
        { pending?: Selection | null; lastUsed?: Selection | null } | undefined
      return state?.pending ?? state?.lastUsed ?? undefined
    } catch {
      return undefined
    }
  }

  // One per plugin instance: answers outlive a failed request so its retry does not ask again.
  const answers = new AnswerMemory()
  // Refinements whose follow-up questions are open in a composer panel.
  const desk = new FollowUpDesk()
  ctx.effect(() => () => { desk.dispose() }, 'dsh-smarter-prompt: follow-up questions')

  // The draft's attachments. Images go through the host's prompt admission, the same
  // validation and content-addressed storage a sent prompt uses (sending the draft later
  // stores the same bytes under the same id). File receipts belong to the session's agent.
  const attachmentServices = (): AttachmentServices | undefined => {
    const store = service('attachments') as AttachmentStoreFace | undefined
    const uploads = service('fileUploads') as { resolve?: (agent: unknown, receiptId: string) => unknown } | undefined
    const agents = service('agents') as { get?: (id: string) => unknown } | undefined
    if (typeof store?.admitPromptContent !== 'function' || typeof store.readFileStream !== 'function') return undefined
    return {
      admit: (parts) => store.admitPromptContent!(parts),
      resolveFile: (sessionId, receiptId) => {
        const agent = typeof agents?.get === 'function' ? agents.get(sessionId) : undefined
        return agent !== undefined && typeof uploads?.resolve === 'function' ? uploads.resolve(agent, receiptId) : undefined
      },
      readFile: (ref, signal) => store.readFileStream!(ref, signal),
    }
  }

  // A session's messages for lookups. The query service reads the whole log, including
  // turns a compaction has since summarized; without it, the live session's current messages.
  const sessionMessages = async (sessionId: string): Promise<unknown> => {
    const query = service('sessionQuery') as { readSession?: (id: string) => Promise<{ events?: unknown }> } | undefined
    if (typeof query?.readSession === 'function') {
      try {
        return messagesOfLog((await query.readSession(sessionId)).events)
      } catch { /* fall back to the live session below */ }
    }
    return liveMessages(service('sessions') as SessionsFace | undefined, sessionId)
  }

  // DSH's web search service (`@deepseek-ai/dsh-web`), the one its own `web_search` tool
  // uses, with whichever provider the user configured. Absent on hosts without it.
  const webSearch = (): WebFace | undefined => {
    const web = service('web') as { search?: WebFace['search'] } | undefined
    return typeof web?.search === 'function' ? { search: (request, signal) => web.search!(request, signal) } : undefined
  }

  // The workspace knowledge file lives in the session's workspace: the directory the session
  // was created in (its header), not its current directory, which `cd` can move into a
  // subfolder or elsewhere. Sessions without one get no knowledge file.
  const knowledge = (sessionId: string): KnowledgeStore | undefined => {
    const sessions = service('sessions') as { get?: (id: string) => { header?: { cwd?: unknown } } | undefined } | undefined
    try {
      const root = sessions?.get?.(sessionId)?.header?.cwd
      return typeof root === 'string' && root !== '' ? fileKnowledgeStore(root) : undefined
    } catch {
      return undefined
    }
  }

  // Next-step suggestions per session; one generation per point of a conversation.
  const nextSteps = new NextStepBook()
  ctx.effect(() => () => { nextSteps.dispose() }, 'dsh-smarter-prompt: next-step suggestions')

  /**
   * Next-step suggestions for one session. `more` asks for new ones; otherwise the ones made for
   * the conversation's current point come back, generated once when there are none.
   */
  async function suggest(sessionId: string, more: boolean, signal: AbortSignal): Promise<NextStepsOutcome> {
    const settings = readLiveSettings(rawConfig)
    const target = modelFor(deps(settings), sessionId)
    if (!target.ok) return target
    const store = config.knowledgeChars > 0 ? knowledge(sessionId) : undefined
    const loaded = store !== undefined ? await loadKnowledge(store, config.knowledgeChars) : undefined
    let messages: unknown = []
    // Same source as the refinement's context: a broken session store reads as no conversation.
    try { messages = liveMessages(service('sessions') as SessionsFace | undefined, sessionId) } catch { messages = [] }
    return nextSteps.request(sessionId, { llm: target.llm, route: target.route, config, messages, knowledge: loaded?.text ?? '' }, more, signal)
  }

  // Auto-suggest (settings page): generate after every completed agent reply, whether or not the
  // user is looking, so the suggestions are ready when the session is next shown. Subagent
  // sessions are skipped: nobody types into their composer.
  ctx.on('session/event' as never, ((session: { id?: unknown; header?: { origin?: unknown } }, event: { type?: unknown; data?: { reason?: { kind?: unknown } } }) => {
    if (event?.type !== TURN_END || event.data?.reason?.kind !== TURN_COMPLETED) return
    if (typeof session?.id !== 'string' || session.header?.origin === SUBAGENT_ORIGIN) return
    if (!readLiveSettings(rawConfig).autoSuggest) return
    const sessionId = session.id
    void suggest(sessionId, false, new AbortController().signal).then((outcome) => {
      if (!outcome.ok && config.logFailures) log?.warn?.(LOG_PREFIX + 'auto-suggest ' + outcome.code + ': ' + outcome.message)
    }, (error: unknown) => {
      if (config.logFailures) log?.warn?.(LOG_PREFIX + 'auto-suggest: ' + errorMessage(error))
    })
  }) as never)

  // Host faces for one request, with the settings that request runs under.
  const deps = (settings: LiveSettings): ImproveDeps => {
    const defaults = service('agentDefaultModel') as { currentSelection?: () => unknown } | undefined
    const attachments = attachmentServices()
    return {
      dedicated: settings.modelSource === 'dedicated'
        ? { provider: settings.provider, model: settings.model, reasoningEffort: settings.reasoningEffort }
        : undefined,
      conversationModel,
      llm: service('llm') as LlmFace | undefined,
      selection: typeof defaults?.currentSelection === 'function'
        ? (defaults.currentSelection() as { provider?: unknown; model?: unknown } | undefined)
        : undefined,
      lastRoute,
      sessions: service('sessions') as SessionsFace | undefined,
      answers,
      web: webSearch(),
      readAttachments: attachments !== undefined
        ? (sessionId: string, wire: readonly unknown[], signal: AbortSignal) => readAttachments(attachments, sessionId, wire, signal)
        : undefined,
      sessionMessages,
      knowledge,
    }
  }

  ctx.effect(() => (ctx as HostContext & {
    webServer: { register(route: ReturnType<typeof createHttpRoute>): () => void }
  }).webServer.register(createHttpRoute({
    publicConfig: () => ({
      ok: true, defaultMode: readLiveSettings(rawConfig).mode, modes: MODE_VALUES,
      maxRatio: Object.fromEntries(MODE_VALUES.map((mode) => [mode, maxRatioFor(config, mode)])),
      smartContext: config.smartContext,
    }),
    maxImageBytes: () => (service('attachments') as AttachmentStoreFace | undefined)?.imageLimits?.maxMessageImageBytes,
    startRefine, desk, suggest,
    warn: (message) => { if (config.logFailures) log?.warn?.(LOG_PREFIX + message) },
  })), 'dsh-smarter-prompt: improve api')

  /**
   * Start one refinement from an `/improve` body. A request that says its client can show
   * the follow-up panel (and names a session) may get questions back instead of a result.
   */
  function startRefine(input: Record<string, unknown>, signal: AbortSignal): Promise<Exchange> {
    // One settings snapshot per refinement: a save landing mid-refinement cannot mix values.
    const settings = readLiveSettings(rawConfig)
    const draft = typeof input.text === 'string' ? input.text : ''
    const sessionId = typeof input.sessionId === 'string' && input.sessionId !== '' ? input.sessionId : ''
    const attachments = Array.isArray(input.attachments) ? input.attachments as unknown[] : []
    // The settings page owns the mode; a request may still name one explicitly.
    const mode: Mode = isOneOf(input.mode, MODE_VALUES) ? input.mode : settings.mode
    const interactive = input.interactive === true && sessionId !== ''
    return desk.start(sessionId, signal, (ask, runSignal) => improveDraft(
      { ...deps(settings), askUser: interactive ? () => ask : undefined },
      config,
      {
        draft, sessionId, mode, signal: runSignal, attachments,
        conversationReasoningEffort: settings.conversationReasoningEffort,
        maxQuestions: settings.maxQuestions,
        lookupRounds: settings.sessionLookupRounds,
        stardeaIdeas: settings.stardeaIdeas,
        stardeaRounds: settings.stardeaRounds,
        stardeaWebSearch: settings.stardeaWebSearch,
      },
    ))
  }
}

/** The session event that ends an agent turn, the reason of one that finished normally, and a subagent session's origin. */
const TURN_END = 'turn/end'
const TURN_COMPLETED = 'completed'
const SUBAGENT_ORIGIN = 'subagent'
