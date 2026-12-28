/**
 * The enhancement orchestrator: generate, ask, gate, repair once, report.
 *
 * Kept free of cordis so the whole reply pipeline can be driven by a stub model in
 * tests — the gates are the product, so they are verified deterministically rather
 * than by hoping a real model misbehaves.
 *
 * Every model call of one refinement goes through one {@link RefineChat}, so each call
 * repeats the previous one's request as its prefix (prompt-cache friendly) and lookups
 * found in one step stay visible to every later step.
 *
 * @module dsh-easy-prompt/orchestrate
 */

import { waitForService } from './abortable.js'
import { extractAnchors } from './anchors.js'
import { orderedAttachmentKey } from './attachments.js'
import { splitCommand } from './command.js'
import type { Mode, ResolvedConfig } from './config.js'
import { collectTurns, formatHistoryBlock, historyContextKey, liveMessages, type HistoryTurn, type SessionsFace } from './history.js'
import { NoRouteError, resolveRoute, type CallFailure, type LlmFace, type ReasoningReport, type Route, type RouteSources } from './llm-call.js'
import { charLength, formatRatio } from './length-gate.js'
import { Lookups, RoundBudget } from './lookups.js'
import { NativeQuestions, type NativeAsk } from './native-questions.js'
import { normalizeOutput } from './normalize.js'
import {
  answersPrompt, attachmentsPrompt, buildAttachmentContent, buildSystemPrompt, buildUserMessage,
  lookupPrompt, questionsPrompt, referenceBlock,
} from './prompts.js'
import { formatAnswers } from './questions.js'
import { contextTrigger } from './context-trigger.js'
import { RefineChat, type UsageReport } from './refine-chat.js'
import { assessRewrite } from './rewrite-quality.js'
import { SessionLookup } from './session-lookup.js'
import { DEFAULT_CONVERSATION_EFFORT, type ConversationEffort } from './settings-fields.js'
import type { AnswerMemory } from './answer-memory.js'

/** Stable error codes the client maps to localized copy. */
export const ERR = {
  EMPTY: 'EMPTY',
  COMMAND: 'COMMAND',
  TOO_LONG: 'TOO_LONG',
  BAD_BODY: 'BAD_BODY',
  NO_ROUTE: 'NO_ROUTE',
  TIMEOUT: 'TIMEOUT',
  ABORTED: 'ABORTED',
  EMPTY_OUTPUT: 'EMPTY_OUTPUT',
  INCOMPLETE_OUTPUT: 'INCOMPLETE_OUTPUT',
  TOOL_CALL: 'TOOL_CALL',
  LENGTH_EXCEEDED: 'LENGTH_EXCEEDED',
  UPSTREAM: 'UPSTREAM',
  /** Inspiration prompts were asked for a session with no finished exchange to build on. */
  NO_CONTEXT: 'NO_CONTEXT',
  UNKNOWN: 'UNKNOWN',
} as const

/** Quality certificate returned on success. */
export interface ImproveMeta {
  mode: Mode
  model: string
  ratio: number
  ratioLabel: string
  elapsedMs: number
  anchors: { total: number; kept: number; reinjected: number }
  note: string
  /** Why session context was used: the smart-context trigger, 'last-turn', 'lookup', or 'none'. */
  contextUsed: string
  /** Follow-up questions asked about missing information, and how many the user answered. */
  questions: { asked: number; answered: number }
  /** This run used a native card; the client must wait for the mounted composer before sending. */
  nativeQuestionShown?: true
  /** Session lookup rounds the model used for the rewrite. */
  lookups: number
  /** Tokens of every model call of the refinement; absent when no call reported any. */
  usage?: UsageReport
  /** Effort for the model response that supplied the final rewrite. */
  reasoning?: ReasoningReport
}

/** Success payload. */
export interface ImproveOk { ok: true; text: string; meta: ImproveMeta }
/** Failure payload — the draft is never touched. */
export interface ImproveErr { ok: false; code: string; message: string }
/** What the route returns. */
export type ImproveOutcome = ImproveOk | ImproveErr

export type { SessionsFace }

/**
 * Turns of context every refinement carries (user requirement): the last exchange is what
 * the user just read, so a new draft most often continues it even without an anaphora.
 */
const ALWAYS_KEPT_TURNS = 1

/** Everything the orchestrator needs from the host. */
export interface ImproveDeps {
  readonly llm: LlmFace | undefined
  /** `agentDefaultModel.currentSelection()` output, when the service exists. */
  readonly selection?: { provider?: unknown; model?: unknown } | undefined
  /** The settings-page dedicated model, present only when that source is selected. */
  readonly dedicated?: { provider?: unknown; model?: unknown; reasoningEffort?: unknown } | undefined
  /** Model picked in the request's conversation, when the host can say. */
  readonly conversationModel?: (sessionId: string) => RouteSources['conversation']
  /** Route captured from the live `llm/stream` waterfall, when one has been seen. */
  readonly lastRoute?: Route | null
  readonly sessions?: SessionsFace | undefined
  /** Native card presenter, scoped by the Host to this request. */
  readonly askNative?: NativeAsk | undefined
  /** Answers kept across a failed refinement, so retrying the same draft does not ask again. */
  readonly answers?: AnswerMemory | undefined
  /**
   * Reads the draft's attachments into model content blocks; undefined on hosts without
   * attachment storage, where attachments are left out.
   */
  readonly readAttachments?: ((sessionId: string, wire: readonly unknown[], signal: AbortSignal) => Promise<readonly unknown[]>) | undefined
  /** Loads a session's messages for lookups; undefined when the host cannot. */
  readonly sessionMessages?: ((sessionId: string, signal?: AbortSignal) => Promise<unknown>) | undefined
}

/** One request. */
export interface ImproveInput {
  readonly draft: string
  /** Explicit changes to make to the current version, separate from the draft itself. */
  readonly feedback?: string
  readonly sessionId: string
  /** Retry answers belong to this client and session; direct callers default to the session id. */
  readonly answerScope?: string | undefined
  readonly mode: Mode
  readonly signal: AbortSignal
  readonly conversationReasoningEffort?: ConversationEffort
  /** Most follow-up questions to ask; 0 asks none. */
  readonly maxQuestions?: number
  /** The draft's attachments, as the composer serialized them. */
  readonly attachments?: readonly unknown[]
  /** Most lookup rounds the rewrite steps may use together; 0 (the default) runs none. */
  readonly lookupRounds?: number
}

/**
 * Host-side failure copy. The client shows its own localized text per code and falls
 * back to these only for a code it does not know; they also go to the host log.
 */
const MESSAGE = Object.freeze({
  EMPTY: '输入框为空',
  COMMAND: '斜杠命令后没有可改写的正文',
  tooLong: (chars: number, max: number): string => '草稿过长（' + String(chars) + ' > ' + String(max) + ' 字符）',
  NO_LLM: '模型服务不可用',
  NO_ROUTE: '未找到可用模型：请在插件设置里选一个模型，或先在会话里选模型',
  ABORTED: '已取消',
  timeout: (ms: number): string => '增强超时（' + String(ms) + 'ms），原文未改动',
  EMPTY_OUTPUT: '模型没有返回内容，原文未改动',
  INCOMPLETE_OUTPUT: '模型未完整返回结果，原文未改动',
  UNUSABLE_OUTPUT: '模型没有返回可用内容，原文未改动',
  TOOL_CALL: '模型返回了工具调用而非提示词，原文未改动',
  upstream: (detail: string): string => '模型调用失败：' + detail + '（原文未改动）',
  lengthExceeded: (chars: number, budget: number, ratio: string): string => '增强结果超出长度上限（' + String(chars) + ' > ' + String(budget)
    + ' 字符，' + ratio + '），已保留原文；可调高长度上限',
})

export function refuse(code: string, message: string): ImproveErr {
  return { ok: false, code, message }
}

/** The outcome of a cancelled refinement. */
function aborted(): ImproveErr {
  return refuse(ERR.ABORTED, MESSAGE.ABORTED)
}

/** The refusal for a failed model call; shared with inspiration prompts. */
export function failureOf(failure: CallFailure, cfg: ResolvedConfig): ImproveErr {
  switch (failure.code) {
    case 'TIMEOUT':
      return refuse(ERR.TIMEOUT, MESSAGE.timeout(cfg.timeoutMs))
    case 'ABORTED':
      return aborted()
    case 'EMPTY':
      return refuse(ERR.EMPTY_OUTPUT, MESSAGE.EMPTY_OUTPUT)
    case 'INCOMPLETE_OUTPUT':
      return refuse(ERR.INCOMPLETE_OUTPUT, MESSAGE.INCOMPLETE_OUTPUT)
    case 'TOOL_CALL':
      return refuse(ERR.TOOL_CALL, MESSAGE.TOOL_CALL)
    default:
      return refuse(ERR.UPSTREAM, MESSAGE.upstream(failure.message))
  }
}

/**
 * The model service and route a request of one session uses, or why there is none. Shared by
 * refinements and inspiration prompts, so both pick the same model the same way.
 *
 * @param deps - host faces (model service, route sources).
 * @param sessionId - the request's session, or '' for none.
 */
export function modelFor(deps: Pick<ImproveDeps, 'llm' | 'dedicated' | 'conversationModel' | 'selection' | 'lastRoute'>, sessionId: string):
  { ok: true; llm: LlmFace; route: Route } | ImproveErr {
  const llm = deps.llm
  if (llm === undefined) return refuse(ERR.NO_ROUTE, MESSAGE.NO_LLM)
  try {
    const route = resolveRoute({
      dedicated: deps.dedicated,
      conversation: sessionId !== '' && deps.conversationModel !== undefined ? deps.conversationModel(sessionId) : undefined,
      defaults: deps.selection,
      lastSeen: deps.lastRoute ?? null,
    })
    return { ok: true, llm, route }
  } catch (error) {
    if (error instanceof NoRouteError) return refuse(ERR.NO_ROUTE, MESSAGE.NO_ROUTE)
    throw error
  }
}

/**
 * Run one enhancement end to end.
 *
 * One model conversation carries the original rewrite, follow-up answers, and at most one
 * quality repair. Rewrite lookups share a budget separate from native follow-up questions.
 *
 * @param deps - host faces (model, route sources, sessions).
 * @param cfg - resolved configuration.
 * @param input - the draft, session, mode, and caller signal.
 * @returns the success payload with its certificate, or a typed failure.
 */
export async function improveDraft(deps: ImproveDeps, cfg: ResolvedConfig, input: ImproveInput): Promise<ImproveOutcome> {
  // ---- local guards: refuse before any model traffic ----
  if (input.draft.trim() === '') return refuse(ERR.EMPTY, MESSAGE.EMPTY)
  // A leading slash token is the harness's command: rewrite only what follows it,
  // then put the prefix back verbatim. A command with no body has nothing to do.
  const split = splitCommand(input.draft)
  if (split.command !== '' && split.body === '') {
    return refuse(ERR.COMMAND, MESSAGE.COMMAND)
  }
  const draft = split.body
  const feedback = input.feedback?.trim() ?? ''
  const inputChars = charLength(draft) + charLength(feedback)
  if (inputChars > cfg.maxInputChars) {
    return refuse(ERR.TOO_LONG, MESSAGE.tooLong(inputChars, cfg.maxInputChars))
  }
  const target = modelFor(deps, input.sessionId)
  if (!target.ok) return target
  const { llm, route } = target
  const started = Date.now()

  // ---- context: the last turn always; more turns only when the draft cannot stand alone ----
  const trigger = cfg.smartContext && cfg.contextTurns > 0
    ? contextTrigger(draft)
    : { needed: false, reason: 'none' as const }
  const turnCount = trigger.needed ? cfg.contextTurns : Math.min(ALWAYS_KEPT_TURNS, cfg.contextTurns)
  let turns: HistoryTurn[] = []
  if (turnCount > 0 && input.sessionId !== '' && deps.sessions !== undefined) {
    // Context is an optimization, never a precondition: a broken session store
    // degrades to no context instead of failing the enhancement.
    try {
      turns = collectTurns(liveMessages(deps.sessions, input.sessionId), turnCount, cfg.contextChars)
    } catch { turns = [] }
  }
  const contextBlock = formatHistoryBlock(turns)
  const contextReason = trigger.needed ? trigger.reason : 'last-turn'

  // ---- attachments: the draft's own, then images of the turns kept above ----
  const attachmentWire = input.attachments ?? []
  const readAttachments = deps.readAttachments
  let current: readonly unknown[] = []
  if (attachmentWire.length > 0 && readAttachments !== undefined) {
    // Like context, attachments only inform the rewrite (the agent receives them anyway),
    // so one that cannot be read is left out rather than failing the refinement.
    try {
      current = await waitForService(input.signal, () => readAttachments(input.sessionId, attachmentWire, input.signal))
    } catch {
      if (input.signal.aborted) return aborted()
      current = []
    }
  }
  const attachmentContent = buildAttachmentContent(turns, current)
  const attachmentExtra = attachmentContent.length > 0 ? [attachmentsPrompt()] : []

  const maxQuestions = input.maxQuestions ?? 0
  const lookupRounds = input.lookupRounds ?? 0
  const load = deps.sessionMessages
  const lookup = lookupRounds > 0 && input.sessionId !== '' && load !== undefined
    ? new SessionLookup((signal) => load(input.sessionId, signal)) : undefined
  const sources = lookup !== undefined ? [lookup] : []
  // Reuse answers only for matching inputs and model references. If an attachment or image
  // cannot be matched reliably, keep new answers local to this request.
  const memory = input.sessionId !== '' ? deps.answers : undefined
  const answerScope = input.answerScope ?? input.sessionId
  const attachmentKey = memory !== undefined && current.length === attachmentWire.length
    ? orderedAttachmentKey(attachmentWire) : undefined
  const historyKey = attachmentKey !== undefined ? historyContextKey(contextBlock, turns) : undefined
  const references = attachmentKey !== undefined && historyKey !== undefined
    ? { attachments: attachmentKey, history: historyKey } : undefined
  let memo = references !== undefined ? memory?.recall(answerScope, draft, feedback, references) : undefined
  let replayed: readonly string[] = []
  if (memo?.lookups !== undefined) {
    const verified = await lookup?.replayVerified(memo.lookups, input.signal)
    if (verified === undefined) memo = undefined
    else replayed = verified
  }
  if (input.signal.aborted) return aborted()
  const recalledLookups = memo?.lookups?.results ?? []
  // Questions a recalled memo already used count against the cap.
  const recalledAsked = memo?.asked ?? 0
  const questionsLeft = Math.max(0, maxQuestions - recalledAsked)
  const native = input.sessionId !== '' && questionsLeft > 0 && deps.askNative !== undefined
    ? new NativeQuestions(questionsLeft, deps.askNative, (asked, answered) => {
      if (input.signal.aborted || (memo === undefined && answered.length === 0)) return
      memo = { asked: recalledAsked + asked, answered: [...(memo?.answered ?? []), ...answered] }
      const results = [...recalledLookups, ...chat.lookupEvidence()]
      const lookups = results.length > 0 ? lookup?.references(results) : undefined
      if (references === undefined || (results.length > 0 && lookups === undefined)) {
        // New answers supersede the old memo even if they can only be used in this run.
        if (answered.length > 0) memory?.forget(answerScope)
        return
      }
      memory?.remember(answerScope, draft, lookups !== undefined ? { ...memo, lookups } : memo, feedback, references)
    }, memo?.answered) : undefined

  // ---- the refinement's one conversation: system prompt and tools fixed from here on ----
  const instructions = [answersPrompt(), ...attachmentExtra]
  if (feedback !== '') instructions.push(
    'Guided revision: apply the user’s changes in <revision_feedback> even where they explicitly override <raw_prompt>. Preserve unaffected details and output only the revised prompt body, not the feedback itself.',
  )
  // Load overrides once per refinement. Provider fallback changes tool instructions, not the base template.
  const baseSystem = buildSystemPrompt(input.mode, instructions)
  const noQuestions = 'Follow-up questions are unavailable. Finish with the confirmed information; do not ask in the rewritten prompt on your own behalf.'
  const plainSystem = [baseSystem, noQuestions].join('\n\n')
  const toolSystem = [baseSystem,
    ...(sources.length > 0 ? [lookupPrompt(lookupRounds)] : []),
    native === undefined ? noQuestions : questionsPrompt(questionsLeft),
  ].join('\n\n')
  const chat = new RefineChat({
    llm, route, config: cfg,
    conversationEffort: route.reasoningEffort === undefined ? input.conversationReasoningEffort ?? DEFAULT_CONVERSATION_EFFORT : undefined,
    lookups: new Lookups(sources, replayed),
    questions: native,
    system: (withTools) => withTools ? toolSystem : plainSystem,
  })
  const rewriteBudget = new RoundBudget(lookupRounds)
  const rewriteTools = Lookups.namesOf(sources)

  // A new model conversation needs both the answers and the context they referred to.
  const retryContext = replayed.length === 0 ? '' : referenceBlock('session_lookup',
    'Verified earlier lookup results that informed the answers in <user_answers>.', 'them', replayed.join('\n\n'))
  const rewriteContext = [contextBlock, retryContext].filter(Boolean).join('\n\n')
  const first = await chat.step({
    text: buildUserMessage(draft, rewriteContext, '', memo !== undefined ? formatAnswers(memo.answered) : '', feedback),
    content: attachmentContent,
  }, rewriteBudget, rewriteTools, input.signal, native !== undefined)
  if (!first.ok) return failureOf(first.failure, cfg)
  let reasoning = first.reasoning
  const rewrite = normalizeOutput(first.text)
  if (rewrite === '') return refuse(ERR.EMPTY_OUTPUT, MESSAGE.UNUSABLE_OUTPUT)

  // The length budget covers what the user supplied: the draft plus their answers.
  const lengthBase = memo !== undefined ? draft + '\n' + memo.answered.map((a) => a.answer).join('\n') : draft
  // A literal missing-anchor check cannot distinguish a requested removal from a lost detail.
  // Guided revisions preserve unaffected facts by instruction, without undoing edits by reinjection.
  const anchors = cfg.fidelityGate && feedback === '' ? extractAnchors(lengthBase) : []

  const quality = assessRewrite(rewrite, anchors, lengthBase, cfg.standardMaxRatio, cfg)
  let repaired: string | undefined
  if (quality.repairTurn !== undefined && !input.signal.aborted) {
    // The repair runs no lookups: it only reworks the rewrite already in the conversation.
    const repair = await chat.step({ text: quality.repairTurn }, new RoundBudget(0), new Set(), input.signal)
    if (repair.ok) {
      const text = normalizeOutput(repair.text)
      if (text !== '') {
        repaired = text
        reasoning = repair.reasoning
      }
    }
  }
  if (input.signal.aborted) return aborted()

  const final = quality.finish(repaired)
  if (!final.ok) {
    return refuse(ERR.LENGTH_EXCEEDED, MESSAGE.lengthExceeded(final.actualChars, final.charBudget, formatRatio(final.ratio)))
  }

  // The answers did their job; a later click on the same draft asks afresh.
  memory?.forget(answerScope)
  const lookupsUsed = rewriteBudget.spent()
  const usage = chat.usage.report()
  return {
    ok: true,
    text: split.prefix + final.text,
    meta: {
      mode: input.mode,
      // The agent's default selection may already carry the provider prefix
      // (e.g. model "zhipuai/glm-5.3-flash"); never render it twice.
      model: route.model.startsWith(route.provider + '/') ? route.model : route.provider + '/' + route.model,
      ratio: Math.round(final.ratio * 100) / 100,
      ratioLabel: formatRatio(final.ratio),
      elapsedMs: Date.now() - started,
      anchors: final.anchors,
      note: final.note,
      contextUsed: contextBlock !== '' ? contextReason : lookupsUsed > 0 || replayed.length > 0 ? 'lookup' : 'none',
      questions: { asked: recalledAsked + (native?.asked ?? 0), answered: memo?.answered.length ?? 0 },
      ...(native !== undefined && native.asked > 0 ? { nativeQuestionShown: true } : {}),
      lookups: lookupsUsed,
      ...(usage !== undefined ? { usage } : {}),
      ...(reasoning !== undefined ? { reasoning } : {}),
    },
  }
}
