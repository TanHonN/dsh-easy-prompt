/**
 * One refinement as one model conversation.
 *
 * Rewrite, follow-up and repair calls append to one conversation. Unless the route
 * falls back to tool-free messages, the instructions and tools stay fixed, and earlier
 * messages are sent unchanged as a cacheable prefix.
 *
 * A step that fails or is cancelled is taken out again, so the conversation only ever holds
 * finished exchanges (a tool call without its result would make the next request invalid).
 *
 * @module dsh-easy-prompt/refine-chat
 */

import type { ResolvedConfig } from './config.js'
import type { ConversationEffort } from './settings-fields.js'
import {
  assistantTextMessage, callModel, toolResultMessage, userMessage,
  type CallResult, type LlmFace, type Route, type TokenUsage, type ToolCall,
} from './llm-call.js'
import { Lookups, type LookupEvidence, type LookupResult, type RoundBudget } from './lookups.js'
import { NativeQuestionCancelled, QUESTION_TOOL, type NativeQuestions } from './native-questions.js'
import { escapeClosingTag, referenceBlock } from './prompts.js'
import { formatAnswers, type AnsweredQuestion } from './questions.js'

/** Token use of a whole refinement, in the plugin's report format. */
export interface UsageReport {
  /** Input tokens that missed the cache: uncached input plus input written to the cache. */
  readonly input: number
  /** Input tokens read from the cache. */
  readonly cached: number
  readonly output: number
}

/** Sums the usage of every call; a call whose adapter reported none adds nothing. */
export class UsageTally {
  private input = 0
  private cached = 0
  private output = 0
  private reported = false

  add(usage: TokenUsage | undefined): void {
    if (usage === undefined) return
    this.reported = true
    this.input += count(usage.inputTokens) + count(usage.cacheWriteTokens)
    this.cached += count(usage.cacheReadTokens)
    this.output += count(usage.outputTokens)
  }

  /** The totals, or undefined when no call reported usage. */
  report(): UsageReport | undefined {
    return this.reported ? { input: this.input, cached: this.cached, output: this.output } : undefined
  }
}

function count(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

/** One user turn: its text and any content blocks after it (images, attached files). */
export interface Turn { readonly text: string; readonly content?: readonly unknown[] }

/** What a refinement's conversation is fixed to when it starts. */
export interface ChatSetup {
  readonly llm: LlmFace
  readonly route: Route
  readonly conversationEffort?: ConversationEffort | undefined
  readonly config: ResolvedConfig
  /** The system prompt, given whether the conversation offers tools. */
  readonly system: (withTools: boolean) => string
  /** Every lookup the conversation offers; their tools are declared on every call. */
  readonly lookups: Lookups
  readonly questions?: NativeQuestions | undefined
}

/** One model reply that called tools, and the results it got back. */
interface ToolExchange {
  readonly reply: unknown
  readonly calls: readonly ToolCall[]
  readonly results: readonly LookupResult[]
  /** The tool-result messages, built once so every later request repeats them unchanged. */
  readonly resultMessages: readonly unknown[]
}

interface MixedToolRound {
  readonly results: readonly LookupResult[]
  readonly progressed: boolean
  readonly confirmed?: readonly AnsweredQuestion[]
}

/** One step: the user turn that opened it, its tool exchanges, and how it ended. */
interface Step {
  readonly turn: Turn
  readonly user: unknown
  readonly exchanges: ToolExchange[]
  /** Native answers to keep if this step must be replayed without tools. */
  confirmed?: readonly AnsweredQuestion[]
  /** The completed reply to this step, which contains no tool calls. */
  final?: { readonly reply: unknown; readonly text: string }
  /** This step's user turn and final reply in the tool-free form, each built once (see plainMessages). */
  plainUser?: unknown
  plainReply?: unknown
}

/** Framing of lookup results inlined into a conversation that can no longer carry tools. */
const INLINE_LOOKUPS = Object.freeze({
  tag: 'session_lookup',
  description: 'Results of the lookups you ran for this request.',
})

/** The append-only conversation of one refinement. */
export class RefineChat {
  readonly usage = new UsageTally()
  private readonly steps: Step[] = []
  private withTools: boolean
  /** Steps run one at a time: a step must find the conversation as the previous one left it. */
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly setup: ChatSetup) {
    this.withTools = setup.lookups.tools().length > 0 || setup.questions !== undefined
  }

  /** Lookups already sent to the model; the reply that is currently asking is not recorded yet. */
  lookupEvidence(): LookupEvidence[] {
    return this.steps.flatMap((step) => step.exchanges.flatMap((exchange) =>
      exchange.results.flatMap((result) => result.evidence === undefined ? [] : [result.evidence])))
  }

  /**
   * Run a user turn and replay the results of its lookups and native question batches before
   * taking the final text. Native questions use their own budget and can only run in the
   * initial rewrite. A lookup past its budget gets one reply without tools to finish.
   *
   * @param turn - the user turn that opens the step.
   * @param budget - lookup rounds this step may use.
   * @param allowed - names of the tools this step may run.
   * @param signal - cancels the step; the conversation is then left as it was before it.
   * @param allowQuestions - whether this step may display native questions.
   * @returns the final reply, or the failure.
   */
  step(turn: Turn, budget: RoundBudget, allowed: ReadonlySet<string>, signal: AbortSignal, allowQuestions = false): Promise<CallResult> {
    const run = this.queue.then(() => this.run(turn, budget, allowed, signal, allowQuestions))
    this.queue = run.catch(() => undefined)
    return run
  }

  private async run(turn: Turn, budget: RoundBudget, allowed: ReadonlySet<string>, signal: AbortSignal, allowQuestions: boolean): Promise<CallResult> {
    const aborted: CallResult = { ok: false, failure: { code: 'ABORTED' }, usage: undefined }
    if (signal.aborted) return aborted
    const step: Step = { turn, user: userMessage(turn.text, turn.content ?? []), exchanges: [] }
    this.steps.push(step)
    const discard = (): void => {
      if (this.steps.at(-1) === step) this.steps.pop()
    }
    const fail = (result: CallResult): CallResult => { discard(); return result }
    let stalled = false
    try {
      for (;;) {
        const result = await this.call(signal)
        if (!result.ok) return fail(result)
        if (result.toolCalls.length === 0) {
          step.final = { reply: result.reply, text: result.text }
          return result
        }
        const questions = this.setup.questions
        if (questions !== undefined && result.toolCalls.some((call) => call.name === QUESTION_TOOL.name)) {
          const round = await this.runMixedToolRound(result.toolCalls, questions, budget, allowed, signal, allowQuestions)
          if (round === undefined) return fail(aborted)
          if (round.confirmed !== undefined) step.confirmed = round.confirmed
          this.record(step, result, round.results)
          // Give one tool-result turn to finish after a refusal; a stubborn model then gets a
          // tool-free request with the confirmed answers instead of an unbounded wait loop.
          if (!round.progressed && stalled) this.withTools = false
          stalled = !round.progressed
        } else if (budget.left() > 0) {
          budget.spend()
          this.record(step, result, await this.setup.lookups.runRound(result.toolCalls, allowed, signal))
        } else {
          // Discard this intermediate reply. The tool-free request keeps earlier results and
          // confirmed answers, but must produce a fresh final reply instead of accepting this text.
          this.withTools = false
        }
        if (signal.aborted) return fail(aborted)
      }
    } catch (error) {
      if (signal.aborted) return fail(aborted)
      // A dependency may reject even when its interface normally reports failure as a result.
      // Keep that rejection visible while preserving the conversation's completed-step invariant.
      discard()
      throw error
    }
  }

  /** Run the lookups before waiting for one native batch, but replay results in model-call order. */
  private async runMixedToolRound(
    calls: readonly ToolCall[], questions: NativeQuestions, budget: RoundBudget,
    allowed: ReadonlySet<string>, signal: AbortSignal, allowQuestions: boolean,
  ): Promise<MixedToolRound | undefined> {
    const lookups = calls.filter((call) => call.name !== QUESTION_TOOL.name)
    const ranLookups = lookups.length > 0 && budget.left() > 0
    if (ranLookups) budget.spend()
    const lookupResults = ranLookups ? await this.setup.lookups.runRound(lookups, allowed, signal) : Lookups.refuseAll(lookups)
    let lookupIndex = 0
    let attemptedBatch = false
    let confirmed: readonly AnsweredQuestion[] | undefined
    const results: LookupResult[] = []
    for (const call of calls) {
      if (call.name !== QUESTION_TOOL.name) {
        results.push(lookupResults[lookupIndex++] ?? { callId: call.id, output: '' })
        continue
      }
      let output: string
      if (!allowQuestions) output = questions.refusal('finish_without_asking')
      else if (attemptedBatch) output = questions.refusal('one_question_batch_per_reply')
      else {
        attemptedBatch = true
        try {
          const asked = await questions.run(call, signal)
          output = asked.output
          if (asked.displayed) confirmed = [...questions.confirmed]
        } catch (error) {
          if (signal.aborted || error instanceof NativeQuestionCancelled) return undefined
          throw error
        }
      }
      results.push({ callId: call.id, output })
    }
    return { results, progressed: ranLookups || confirmed !== undefined, ...(confirmed !== undefined ? { confirmed } : {}) }
  }

  private record(step: Step, result: Extract<CallResult, { ok: true }>, results: readonly LookupResult[]): void {
    step.exchanges.push({
      reply: result.reply, calls: result.toolCalls, results,
      resultMessages: results.map((entry) => toolResultMessage(entry.callId, entry.output)),
    })
  }

  /** One call over the conversation so far. */
  private async call(signal: AbortSignal): Promise<CallResult> {
    for (;;) {
      const tools = this.withTools ? [
        ...this.setup.lookups.tools(), ...(this.setup.questions !== undefined ? [QUESTION_TOOL] : []),
      ] : []
      const result = await callModel(this.setup.llm, {
        route: this.setup.route, config: this.setup.config, signal,
        conversationEffort: this.setup.conversationEffort,
        system: this.setup.system(this.withTools),
        messages: this.withTools ? this.nativeMessages() : this.plainMessages(),
        ...(tools.length > 0 ? { tools } : {}),
      })
      this.usage.add(result.usage)
      // A route that refuses tools must not cost the user the refinement: ask again without
      // them, for the rest of the refinement. This one-time switch re-sends the conversation
      // in a tool-free form (plainMessages), giving up the cached prefix once.
      if (!result.ok && this.withTools && result.failure.code === 'UPSTREAM' && result.failure.allowToolFallback) {
        this.withTools = false
        continue
      }
      return result
    }
  }

  /** The conversation with its tool calls and results, exactly as earlier calls sent it. */
  private nativeMessages(): unknown[] {
    return this.steps.flatMap((step) => [
      step.user,
      ...step.exchanges.flatMap((exchange) => [exchange.reply, ...exchange.resultMessages]),
      ...(step.final !== undefined ? [step.final.reply] : []),
    ])
  }

  /**
   * The conversation for a route that takes no tools: each step's lookup results inlined
   * into its user turn, and a reply that called tools as plain text. Each part is built once
   * (no tool exchange can be added once tools are off), so later calls repeat it unchanged.
   */
  private plainMessages(): unknown[] {
    return this.steps.flatMap((step) => {
      step.plainUser ??= step.exchanges.length === 0 ? step.user : userMessage(this.inlineLookups(step), step.turn.content ?? [])
      if (step.final === undefined) return [step.plainUser]
      step.plainReply ??= step.exchanges.length === 0
        ? step.final.reply
        : assistantTextMessage(this.setup.route, step.final.text)
      return [step.plainUser, step.plainReply]
    })
  }

  /** A step's user turn with the results of its lookups appended as a reference block. */
  private inlineLookups(step: Step): string {
    const lookups = step.exchanges.flatMap((exchange) => exchange.calls.flatMap((call, position) =>
      call.name === QUESTION_TOOL.name ? [] : [escapeClosingTag(call.name + ' ' + call.arguments) + '\n' + (exchange.results[position]?.output ?? '')]))
    const answers = step.confirmed ?? []
    return [step.turn.text,
      ...(lookups.length > 0 ? [referenceBlock(INLINE_LOOKUPS.tag, INLINE_LOOKUPS.description, 'them', lookups.join('\n\n'))] : []),
      ...(answers.length > 0 ? [formatAnswers(answers)] : []),
    ].join('\n\n')
  }
}
