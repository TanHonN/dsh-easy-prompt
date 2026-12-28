/**
 * One streaming model call: route resolution, cancellation, timeout, and reply
 * assembly. A call sends a whole conversation and returns the model's reply as an
 * assistant message the caller appends to that conversation (see refine-chat.ts), plus
 * the reply's text, its tool calls, and the token usage the adapter reported.
 *
 * The llm service is addressed STRUCTURALLY (type-only import + an inline message
 * object) rather than through a runtime import of `@deepseek-ai/dsh-llm`. A plugin
 * installed with its own copy of that package would otherwise resolve a different
 * version than the running host, and the two copies need not agree on the message
 * object. Type-only imports are erased at emit, so the built plugin carries no
 * runtime dependency on the harness at all.
 *
 * @module dsh-easy-prompt/llm-call
 */

import { waitForService } from './abortable.js'
import type { ResolvedConfig } from './config.js'
import { ReplyAssembler, type StreamBlock } from './model-messages.js'
import type { ConversationEffort } from './settings-fields.js'
import { errorMessage, trimmedText } from './values.js'

export { assistantTextMessage, toolResultMessage, userMessage } from './model-messages.js'

/**
 * The model-request shape this plugin builds, declared structurally.
 *
 * Deliberately not imported from `@deepseek-ai/dsh-llm`: a plugin that resolves
 * its own copy of that package would type-check against a different version than
 * the running host. Only the fields the harness contract documents are used.
 */
export interface GenerateOptions {
  provider: string
  model: string
  system?: string
  messages: readonly unknown[]
  /** Tools the model may call; omitted on every call that offers none. */
  tools?: readonly ToolSchema[]
  temperature?: number
  maxTokens?: number
  signal?: AbortSignal
  reasoningEffort?: string
}

/** JSON-schema description of one tool, as the harness sends it to the model. */
export interface ToolSchema {
  readonly name: string
  readonly description: string
  readonly parameters: Record<string, unknown>
}

/** One tool invocation the model asked for; `arguments` is the raw JSON string it wrote. */
export interface ToolCall { readonly id: string; readonly name: string; readonly arguments: string }

/** Token accounting of one call, as `@deepseek-ai/dsh-llm` defines it (disjoint counts). */
export interface TokenUsage {
  readonly inputTokens?: number
  readonly outputTokens?: number
  readonly cacheReadTokens?: number
  readonly cacheWriteTokens?: number
}

/** One streamed chunk: only the discriminants this plugin reads are named. */
export type StreamChunk =
  | { readonly type: 'text-delta'; readonly index?: number; readonly text: string }
  | { readonly type: 'reasoning-delta'; readonly index?: number; readonly text: string }
  | { readonly type: 'tool-call-delta'; readonly index?: number; readonly id?: string; readonly name?: string; readonly argumentsDelta?: string }
  | { readonly type: 'block-end'; readonly index?: number; readonly block?: StreamBlock }
  | { readonly type: 'usage'; readonly usage?: TokenUsage }
  | { readonly type: 'finish'; readonly reason?: { readonly kind?: string; readonly failure?: { readonly message?: string } }; readonly replayState?: unknown }
  | { readonly type: string }

interface ModelInfo {
  readonly reasoning?: {
    readonly efforts: readonly { readonly id: string }[]
    readonly defaultEffort?: string
  }
}

type CallControls = Pick<GenerateOptions, 'reasoningEffort' | 'maxTokens' | 'temperature'>
type CallConfig = Pick<GenerateOptions, 'provider' | 'model'> & CallControls

/** The slice of `ctx.llm` this plugin uses. Capability APIs are optional on older hosts. */
export interface LlmFace {
  stream(options: GenerateOptions): AsyncIterable<StreamChunk>
  resolveModelInfo?(provider: string, model: string, signal?: AbortSignal): Promise<ModelInfo>
  prepareCall?(config: CallConfig, signal?: AbortSignal, configure?: (controls: CallControls, info: ModelInfo) => CallControls): Promise<{
    config: CallConfig
    stream(options: GenerateOptions): AsyncIterable<StreamChunk>
  }>
}

/**
 * One resolved provider/model route. `reasoningEffort`, when present, overrides the
 * plugin-wide effort (the dedicated model carries its own; empty means adapter default).
 */
export interface Route {
  readonly provider: string
  readonly model: string
  readonly reasoningEffort?: string
  /** Explicit effort from the session that supplied this route, if it had one. */
  readonly sessionEffort?: string
}

/** Reasoning controls for the conversation-model response that produced a rewrite. */
export interface ReasoningReport {
  readonly requested: ConversationEffort
  /** Absent when the host cannot report a concrete model default. */
  readonly effective?: string
  readonly fallback?: 'unsupported-override' | 'unsupported-session' | 'capabilities-unavailable'
}

/** Why a call produced no usable text. */
export type CallFailure =
  | { readonly code: 'ABORTED' }
  | { readonly code: 'TIMEOUT' }
  | { readonly code: 'EMPTY' }
  | { readonly code: 'TOOL_CALL' }
  | { readonly code: 'INCOMPLETE_OUTPUT' }
  | { readonly code: 'UPSTREAM'; readonly message: string; readonly allowToolFallback: boolean }

/**
 * Outcome of one call. `toolCalls` is non-empty only when the request offered tools and
 * the model used them; `text` may then be empty. `reply` is the model's whole response as
 * an assistant message, ready to be appended to the conversation it answered. `usage` is
 * what the adapter reported for the call, failed calls included.
 */
export type CallResult =
  | { readonly ok: true; readonly text: string; readonly toolCalls: readonly ToolCall[]; readonly reply: unknown; readonly usage: TokenUsage | undefined; readonly reasoning?: ReasoningReport }
  | { readonly ok: false; readonly failure: CallFailure; readonly usage: TokenUsage | undefined }

/** What to ask the model for. */
export interface CallRequest {
  readonly route: Route
  readonly system: string
  /** The whole conversation, oldest first (see {@link userMessage}, {@link toolResultMessage}). */
  readonly messages: readonly unknown[]
  /** Tools the model may call. */
  readonly tools?: readonly ToolSchema[]
  readonly config: ResolvedConfig
  readonly signal: AbortSignal
  readonly conversationEffort?: ConversationEffort | undefined
  /** Keep a route or legacy effort only when a host with capability discovery advertises it. */
  readonly checkRouteEffort?: boolean
}

/** Reason a route could not be resolved. */
export class NoRouteError extends Error {
  constructor() {
    super('dsh-easy-prompt: no provider/model route available (pick a model in the plugin settings or in this conversation)')
    this.name = 'NoRouteError'
  }
}

/** A provider/model pair from any host source; anything else counts as absent. */
type RouteLike = { provider?: unknown; model?: unknown } | null | undefined

function routeOf(candidate: RouteLike): Route | null {
  const provider = trimmedText(candidate?.provider)
  const model = trimmedText(candidate?.model)
  return provider !== '' && model !== '' ? { provider, model } : null
}

/** Where a route may come from, in the order {@link resolveRoute} tries them. */
export interface RouteSources {
  /** Dedicated model from the settings page; used only when the source is `dedicated`. */
  readonly dedicated?: (RouteLike & { reasoningEffort?: unknown }) | undefined
  /** Model picked in this conversation (next request, else last used). */
  readonly conversation?: RouteLike & { reasoningEffort?: unknown }
  /** The harness default-model selection. */
  readonly defaults?: RouteLike
  /** Route captured from the most recent real model call. */
  readonly lastSeen?: Route | null
}

/**
 * Resolve the route for one call, in precedence order: the dedicated model (when the
 * user chose one), the conversation's own model, the harness default selection, then
 * the last route seen on the live `llm/stream` waterfall.
 *
 * @param sources - the candidate routes.
 * @returns the route to use.
 * @throws {NoRouteError} when nothing is available.
 */
export function resolveRoute(sources: RouteSources): Route {
  const dedicated = routeOf(sources.dedicated)
  if (dedicated !== null) {
    return { ...dedicated, reasoningEffort: trimmedText(sources.dedicated?.reasoningEffort) }
  }
  const conversation = routeOf(sources.conversation)
  if (conversation !== null) {
    const sessionEffort = trimmedText(sources.conversation?.reasoningEffort)
    return sessionEffort !== '' ? { ...conversation, sessionEffort } : conversation
  }
  const picked = routeOf(sources.defaults) ?? sources.lastSeen ?? null
  if (picked !== null) return picked
  throw new NoRouteError()
}

/** Choose an explicit, advertised effort. Undefined leaves the choice to the host. */
function selectEffort(requested: ConversationEffort, session: string | undefined, info: ModelInfo): ReasoningReport {
  const supports = (value: string | undefined): value is string => value !== undefined
    && info.reasoning?.efforts.some((effort) => effort.id === value) === true
  if (requested !== 'follow' && supports(requested)) return { requested, effective: requested }
  const fallback = requested !== 'follow' ? 'unsupported-override' : session !== undefined && !supports(session) ? 'unsupported-session' : undefined
  return { requested, ...(supports(session) ? { effective: session } : {}), ...(fallback !== undefined ? { fallback } : {}) }
}

/** Resolve and stream under one registration when the host offers prepared calls. */
async function conversationStream(
  llm: LlmFace,
  options: GenerateOptions,
  requested: ConversationEffort,
  sessionEffort: string | undefined,
): Promise<{ stream: AsyncIterable<StreamChunk>; reasoning: ReasoningReport }> {
  const { provider, model, maxTokens, temperature, signal } = options
  let choice: ReasoningReport | undefined
  if (llm.prepareCall !== undefined) {
    const prepared = await llm.prepareCall({ provider, model, maxTokens, temperature }, signal, (controls, info) => {
      choice = selectEffort(requested, sessionEffort, info)
      return choice.effective === undefined ? controls : { ...controls, reasoningEffort: choice.effective }
    })
    signal?.throwIfAborted()
    // Older prepareCall implementations can ignore configure. Use their model-info API instead.
    if (choice !== undefined) {
      const actual = prepared.config.reasoningEffort
      return {
        stream: prepared.stream({ ...options, ...prepared.config }),
        reasoning: { ...choice, ...(actual !== undefined ? { effective: actual } : {}) },
      }
    }
  }

  const info = await llm.resolveModelInfo?.(provider, model, signal)
  signal?.throwIfAborted()
  choice = info !== undefined ? selectEffort(requested, sessionEffort, info)
    : { requested, ...(requested !== 'follow' || sessionEffort !== undefined ? { fallback: 'capabilities-unavailable' as const } : {}) }
  if (choice.effective !== undefined) options.reasoningEffort = choice.effective
  const actual = choice.effective ?? info?.reasoning?.defaultEffort
  return { stream: llm.stream(options), reasoning: { ...choice, ...(actual !== undefined ? { effective: actual } : {}) } }
}

/**
 * Run one model call and assemble its reply.
 *
 * Cancellation and timeout both signal the underlying stream and stop waiting
 * for the adapter. An interrupted call yields no text at all.
 *
 * @param llm - the llm service.
 * @param request - route, conversation, config, and caller signal.
 * @returns the assembled reply or a typed failure, each with the call's token usage.
 */
export async function callModel(llm: LlmFace, request: CallRequest): Promise<CallResult> {
  const controller = new AbortController()
  let timedOut = false
  const onAbort = (): void => { controller.abort() }
  request.signal.addEventListener('abort', onAbort, { once: true })
  const timer = request.config.timeoutMs > 0
    ? setTimeout(() => {
      if (controller.signal.aborted) return
      timedOut = true
      controller.abort()
    }, request.config.timeoutMs)
    : null

  // Adapters emit usage before the terminal finish, so a call that fails after it still reports it.
  let usage: TokenUsage | undefined
  const fail = (failure: CallFailure): CallResult => ({ ok: false, failure, usage })
  // If the deadline fired first, a later caller cancel does not change its outcome.
  const interrupted = (): CallResult | null => {
    if (timedOut) return fail({ code: 'TIMEOUT' })
    if (request.signal.aborted) return fail({ code: 'ABORTED' })
    return null
  }

  let finishReason: Extract<StreamChunk, { type: 'finish' }>['reason']
  let replayState: unknown
  let reasoning: ReasoningReport | undefined
  const reply = new ReplyAssembler()
  const upstream = (message: string): CallResult => fail({
    code: 'UPSTREAM', message,
    // A provider may reject the tools before generating anything. Do not retry as if it
    // refused them when it had already started writing the answer or a tool call.
    allowToolFallback: reply.text().trim() === '' && reply.toolCalls().length === 0,
  })
  const offersTools = request.tools !== undefined && request.tools.length > 0
  try {
    const options: GenerateOptions = {
      provider: request.route.provider,
      model: request.route.model,
      system: request.system,
      messages: request.messages,
      temperature: request.config.temperature,
      maxTokens: request.config.maxTokens,
      signal: controller.signal,
    }
    if (offersTools) options.tools = request.tools
    const stopped = interrupted()
    if (stopped !== null) return stopped

    let stream: AsyncIterable<StreamChunk>
    if (request.conversationEffort !== undefined) {
      const effort = request.conversationEffort
      const prepared = await waitForService(controller.signal, () => conversationStream(llm, options, effort, request.route.sessionEffort))
      stream = prepared.stream
      reasoning = prepared.reasoning
    } else {
      const effort = request.route.reasoningEffort ?? request.config.reasoningEffort
      if (effort !== '') {
        const info = request.checkRouteEffort === true
          ? await waitForService(controller.signal, async () => llm.resolveModelInfo?.(options.provider, options.model, controller.signal))
          : undefined
        controller.signal.throwIfAborted()
        if (info === undefined || info.reasoning?.efforts.some((choice) => choice.id === effort) === true) {
          options.reasoningEffort = effort
        }
      }
      stream = llm.stream(options)
    }
    const iterator = stream[Symbol.asyncIterator]()
    try {
      for (;;) {
        const step = await waitForService(controller.signal, () => iterator.next())
        controller.signal.throwIfAborted()
        if (step.done === true) break
        const chunk = step.value
        if (chunk.type === 'usage') usage = (chunk as Extract<StreamChunk, { type: 'usage' }>).usage
        else if (chunk.type === 'finish') {
          const finish = chunk as Extract<StreamChunk, { type: 'finish' }>
          finishReason = finish.reason
          replayState = finish.replayState
          break
        } else reply.push(chunk)
      }
    } finally {
      // Start cleanup even on cancellation and observe a late rejection, but
      // never keep the caller waiting past cancellation or the deadline.
      if (typeof iterator.return === 'function') {
        try {
          const closing = Promise.resolve(iterator.return(undefined)).catch(() => undefined)
          await waitForService(controller.signal, () => closing)
        } catch { /* Interrupted or already settling. */ }
      }
    }
  } catch (error) {
    return interrupted() ?? upstream(errorMessage(error))
  } finally {
    if (timer !== null) clearTimeout(timer)
    request.signal.removeEventListener('abort', onAbort)
  }

  const stopped = interrupted()
  if (stopped !== null) return stopped
  if (finishReason?.kind === 'aborted') return fail({ code: 'ABORTED' })
  if (finishReason?.kind === 'error') {
    const message = finishReason.failure?.message
    return upstream(typeof message === 'string' ? message : 'model call failed')
  }
  // Stream exhaustion (including EOF without a reason), a token cap, and unknown finish
  // reasons do not confirm that the visible text or tool arguments are complete.
  if (finishReason?.kind !== 'stop' && finishReason?.kind !== 'tool-calls') return fail({ code: 'INCOMPLETE_OUTPUT' })
  const calls = reply.toolCalls()
  if (finishReason.kind === 'tool-calls' && calls.length === 0) return fail({ code: 'INCOMPLETE_OUTPUT' })
  const text = reply.text()
  const blank = text.trim() === ''
  const success = (toolCalls: readonly ToolCall[]): CallResult => ({
    ok: true, text, toolCalls, reply: reply.message(request.route, replayState), usage,
    ...(reasoning !== undefined ? { reasoning } : {}),
  })
  if (calls.length > 0) return offersTools ? success(calls) : fail({ code: 'TOOL_CALL' })
  if (blank) return fail({ code: 'EMPTY' })
  return success([])
}
