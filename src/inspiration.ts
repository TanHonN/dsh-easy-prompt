/**
 * Inspiration prompts for the message the user is most likely to type next, read
 * from the latest turns of the conversation and written in the user's voice. Offered while the
 * composer is empty, in every mode.
 *
 * One model call per generation, with the latest turns as context and no tools. Inspiration
 * belong to one point of the conversation (its {@link conversationKey}):
 * asking again for the same point returns the ones already made, asking for more avoids all of
 * them, and a new agent reply starts afresh. {@link InspirationBook} keeps them per session, so the
 * automatic run after an agent reply and the user's click share one result.
 *
 * @module dsh-easy-prompt/inspiration
 */

import { createHash } from 'node:crypto'
import type { ResolvedConfig } from './config.js'
import { collectTurns, formatTurns, speakerOf, textOf, type HistoryTurn, type TurnLabels } from './history.js'
import { callModel, userMessage, type LlmFace, type Route } from './llm-call.js'
import { ERR, failureOf, refuse, type ImproveErr } from './orchestrate.js'
import { escapeClosingTag, inspirationPrompt, referenceBlock } from './prompts.js'

/** Inspiration per request (user decision: two, one row of the popover's cards). */
export const INSPIRATION_PROMPT_COUNT = 2

/** Sessions whose prompts are kept; the least recently used goes first beyond this. */
const MAX_SESSIONS = 50

/** Tag wrapping the prompts, and one prompt inside it. */
const BLOCK_RE = /<inspiration>([\s\S]*?)<\/inspiration>/gi
const ITEM_RE = /<prompt>([\s\S]*?)<\/prompt>/gi

/**
 * Speaker labels of the conversation the model reads. Neutral role names, not the refinement's
 * Chinese labels: the model took the language of those labels for the user's and wrote every
 * prompt in Chinese whatever the conversation's language (user report).
 */
const SPEAKER: TurnLabels = Object.freeze({ user: 'USER: ', assistant: 'AGENT: ' })

/** Frames of the request's user turn. */
const FRAME = Object.freeze({
  conversation: { tag: 'recent_conversation', description: 'The latest turns of the user\'s conversation with their agent, oldest first.' },
  avoid: 'already_inspired',
  // A prediction of the user's own next message (user decision), not a recommended next task: asked
  // for "next steps", the model proposed work for the agent rather than what the user would say.
  ask: (count: number): string => 'Predict the ' + String(count) + ' messages the USER is most likely to type next, most likely first, '
    + 'in their own voice and in the language of the USER\'s latest message.',
})

/** Host-side failure copy (the client shows its own text per code). */
const MESSAGE = Object.freeze({
  NO_CONTEXT: 'the conversation has no finished exchange to base inspiration on yet',
  NO_INSPIRATION_PROMPTS: 'the model gave no prompts',
})

/** Inspiration for one point of a conversation. */
export interface Inspiration {
  /** The conversation point they were made for. */
  readonly key: string
  /** Every prompt made for it, oldest first. */
  readonly prompts: readonly string[]
}

/** What a request returns. */
export type InspirationOutcome = { readonly ok: true } & Inspiration | ImproveErr

/** Everything one generation needs from the host. */
export interface InspirationContext {
  readonly llm: LlmFace
  readonly route: Route
  readonly config: ResolvedConfig
  /** The session's messages (derived), oldest first. */
  readonly messages: unknown
}

/**
 * Identity of the conversation's latest point: how many messages the user and the agent have
 * exchanged, and the last of them. A new agent reply changes it; tool traffic does not.
 *
 * @param messages - the session's messages, any shape `speakerOf` understands.
 * @returns the key, or '' when the user and the agent have not exchanged anything yet.
 */
export function conversationKey(messages: unknown): string {
  if (!Array.isArray(messages)) return ''
  const texts = (messages as unknown[]).flatMap((message) => {
    const speaker = speakerOf(message)
    const text = speaker !== null ? textOf(message as never) : ''
    return text !== '' ? [speaker + ':' + text] : []
  })
  if (texts.length === 0) return ''
  return createHash('sha256').update(String(texts.length) + '\n' + (texts[texts.length - 1] ?? '')).digest('hex').slice(0, 16)
}

/**
 * Read the prompts out of a model reply.
 *
 * @param raw - the model reply.
 * @param avoid - prompts already made; a repeat (ignoring case and spacing) is dropped.
 * @param max - most prompts to keep.
 * @returns new, distinct, single-line prompts in reply order.
 */
export function parseInspiration(raw: string, avoid: readonly string[], max: number): string[] {
  const seen = new Set(avoid.map(sameKey))
  const found: string[] = []
  for (const block of raw.matchAll(BLOCK_RE)) {
    for (const item of (block[1] ?? '').matchAll(ITEM_RE)) {
      const text = (item[1] ?? '').replace(/\s+/gu, ' ').trim()
      const key = sameKey(text)
      if (text === '' || seen.has(key) || found.length >= max) continue
      seen.add(key)
      found.push(text)
    }
  }
  return found
}

function sameKey(text: string): string {
  return text.toLowerCase().replace(/\s+/gu, ' ').trim()
}

/**
 * Ask the model for new prompts.
 *
 * @param context - model, route, configuration and conversation.
 * @param turns - the turns the model reads.
 * @param avoid - prompts already made for this point.
 * @param signal - cancels the call.
 * @returns the new prompts, or why there are none.
 */
async function generate(context: InspirationContext, turns: readonly HistoryTurn[], avoid: readonly string[], signal: AbortSignal): Promise<string[] | ImproveErr> {
  const parts = [
    referenceBlock(FRAME.conversation.tag, FRAME.conversation.description, 'it', escapeClosingTag(formatTurns(turns, SPEAKER))),
    avoid.length > 0 ? '<' + FRAME.avoid + '>\n' + avoid.map((text) => '- ' + escapeClosingTag(text)).join('\n') + '\n</' + FRAME.avoid + '>' : '',
    FRAME.ask(INSPIRATION_PROMPT_COUNT),
  ]
  const result = await callModel(context.llm, {
    route: context.route,
    config: context.config,
    checkRouteEffort: true,
    signal,
    system: inspirationPrompt(INSPIRATION_PROMPT_COUNT),
    messages: [userMessage(parts.filter((part) => part !== '').join('\n\n'))],
  })
  if (!result.ok) return failureOf(result.failure, context.config)
  const found = parseInspiration(result.text, avoid, INSPIRATION_PROMPT_COUNT)
  return found.length > 0 ? found : refuse(ERR.EMPTY_OUTPUT, MESSAGE.NO_INSPIRATION_PROMPTS)
}

/** One session's prompts, and the generation running for it. */
interface Entry {
  readonly key: string
  prompts: string[]
  running: Promise<InspirationOutcome> | null
}

/** Inspiration prompts per session, for one plugin instance. */
export class InspirationBook {
  private readonly entries = new Map<string, Entry>()
  private readonly stop = new AbortController()

  /**
   * The prompts made for the conversation's current point, or none.
   *
   * @param sessionId - the session.
   * @param key - its current {@link conversationKey}.
   * @returns them, waiting for a generation still running; undefined when none were made.
   */
  async peek(sessionId: string, key: string): Promise<InspirationOutcome | undefined> {
    const entry = this.current(sessionId, key)
    if (entry === undefined) return undefined
    if (entry.running !== null) return entry.running
    return entry.prompts.length > 0 ? { ok: true, key, prompts: entry.prompts } : undefined
  }

  /**
   * The prompts for the conversation's current point. With `more`, or when none were made
   * yet, the model is asked for new ones (avoiding every earlier one); otherwise the ones made
   * are returned as they are. Requests for one point share one generation.
   *
   * @param sessionId - the session.
   * @param context - what a generation needs; its messages decide the point.
   * @param more - ask for new prompts even when some exist.
   * @param signal - the caller leaving; a shared generation keeps running for the others.
   * @returns every prompt for the point, or why there are none (earlier ones are kept).
   */
  async request(sessionId: string, context: InspirationContext, more: boolean, signal: AbortSignal): Promise<InspirationOutcome> {
    const key = conversationKey(context.messages)
    if (key === '') return refuse(ERR.NO_CONTEXT, MESSAGE.NO_CONTEXT)
    const turns = collectTurns(context.messages, Math.max(1, context.config.contextTurns), context.config.contextChars)
    if (turns.length === 0) return refuse(ERR.NO_CONTEXT, MESSAGE.NO_CONTEXT)
    let entry = this.current(sessionId, key)
    if (entry === undefined) {
      entry = { key, prompts: [], running: null }
      this.remember(sessionId, entry)
    }
    if (more) return race(this.more(entry, context, turns), signal)
    if (entry.running === null && entry.prompts.length === 0) entry.running = this.run(entry, context, turns)
    if (entry.running === null) return { ok: true, key, prompts: entry.prompts }
    return race(entry.running, signal)
  }

  /**
   * New prompts for a "more" request. One that arrives while a generation for the same point
   * is running (the automatic one after an agent reply, or a first click) waits for it and then
   * makes its own, avoiding what that one made. Joining it instead answered the click with the
   * running generation's prompts, so the user saw the automatic ones in place of new ones.
   */
  private async more(entry: Entry, context: InspirationContext, turns: readonly HistoryTurn[]): Promise<InspirationOutcome> {
    while (entry.running !== null) {
      try { await entry.running } catch { /* that generation's failure is its own caller's */ }
    }
    entry.running = this.run(entry, context, turns)
    return entry.running
  }

  /** Abort every generation; the book is unusable afterwards. */
  dispose(): void {
    this.stop.abort()
    this.entries.clear()
  }

  private async run(entry: Entry, context: InspirationContext, turns: readonly HistoryTurn[]): Promise<InspirationOutcome> {
    try {
      const found = await generate(context, turns, entry.prompts, this.stop.signal)
      if (!Array.isArray(found)) return found
      entry.prompts = [...entry.prompts, ...found]
      return { ok: true, key: entry.key, prompts: entry.prompts }
    } finally {
      entry.running = null
    }
  }

  /** The session's entry if it belongs to `key`; refreshed as the most recently used. */
  private current(sessionId: string, key: string): Entry | undefined {
    const entry = this.entries.get(sessionId)
    if (entry === undefined || entry.key !== key) return undefined
    this.remember(sessionId, entry)
    return entry
  }

  private remember(sessionId: string, entry: Entry): void {
    this.entries.delete(sessionId)
    this.entries.set(sessionId, entry)
    if (this.entries.size > MAX_SESSIONS) {
      const oldest = this.entries.keys().next().value
      if (oldest !== undefined) this.entries.delete(oldest)
    }
  }
}

/** The shared generation's outcome, or ABORTED as soon as this caller's signal fires. */
function race(running: Promise<InspirationOutcome>, signal: AbortSignal): Promise<InspirationOutcome> {
  if (signal.aborted) return Promise.resolve(refuse(ERR.ABORTED, ERR.ABORTED))
  return new Promise((resolve, reject) => {
    const onAbort = (): void => { resolve(refuse(ERR.ABORTED, ERR.ABORTED)) }
    signal.addEventListener('abort', onAbort, { once: true })
    running.then(resolve, reject).finally(() => { signal.removeEventListener('abort', onAbort) })
  })
}
