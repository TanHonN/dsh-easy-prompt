/**
 * Lookups the refinement model may run over the conversation's earlier messages (session-lookup.ts).
 *
 * A round is one model response that calls tools; every call in it runs and its output
 * goes back to the model as a tool result in the refinement's conversation (refine-chat.ts).
 *
 * @module dsh-easy-prompt/lookups
 */

import { createHash } from 'node:crypto'
import type { ToolCall, ToolSchema } from './llm-call.js'

/** Limits shared by every lookup source. */
const LIMIT = Object.freeze({
  /** Most calls one round runs; further calls in the same response are refused. */
  callsPerRound: 4,
  /**
    * Characters of lookup output one refinement keeps in total, so lookups cannot crowd out
    * the draft.
   */
  totalChars: 30000,
})

/** Tool-result copy for calls that are not run or not kept whole. */
const REFUSAL = Object.freeze({
  tooMany: 'Not run: at most ' + String(LIMIT.callsPerRound) + ' lookups per round.',
  noRounds: 'Not run: no lookup rounds are left for this step. Answer now without calling tools.',
  notHere: (name: string): string => 'Not run: ' + name + ' is not available in this step.',
  unknown: (names: readonly string[]): string => 'Unknown tool. Available: ' + names.join(', ') + '.',
  truncated: '\n… (lookup results truncated)',
  exhausted: 'Not kept: the lookup output limit of this refinement is reached. Answer with what you have.',
})

/** One kind of lookup: the tools it offers and how it runs one call of them. */
export interface LookupSource {
  readonly tools: readonly ToolSchema[]
  /**
   * Run one call of one of this source's tools.
   * @returns the tool output; a failure is reported as text, never thrown.
   */
  run(call: ToolCall, signal: AbortSignal): Promise<string>
}

/** One tool call's output, keyed by the call it answers. */
export interface LookupResult { readonly callId: string; readonly output: string; readonly evidence?: LookupEvidence }

/** Replay only the part of a real lookup that was visible to the model. */
export interface LookupEvidence {
  readonly name: string
  readonly arguments: string
  readonly room: number
  readonly digest: string
}

const outputDigest = (text: string): string => createHash('sha256').update(text, 'utf16le').digest('hex')
const visibleOutput = (text: string, room: number): string => text.length <= room ? text : text.slice(0, room) + REFUSAL.truncated

/** Recover the exact previously visible output only when it still matches. */
export function verifiedLookupOutput(evidence: LookupEvidence, text: string): string | undefined {
  const output = visibleOutput(text, evidence.room)
  return evidence.digest === outputDigest(output) ? output : undefined
}

/** Lookup rounds one budget may still use. */
export class RoundBudget {
  private used = 0
  constructor(private readonly max: number) {}

  /** Rounds left. */
  left(): number {
    return Math.max(0, this.max - this.used)
  }

  /** Rounds taken so far. */
  spent(): number {
    return this.used
  }

  /** Take one round. */
  spend(): void {
    this.used += 1
  }
}

/** Every lookup source of one refinement, behind one tool list. */
export class Lookups {
  /** Lookup output kept so far, in characters. */
  private size: number

  constructor(private readonly sources: readonly LookupSource[], replayed: readonly string[] = []) {
    this.size = replayed.reduce((size, output) => size + output.length, 0)
  }

  /** The tools of every source, in source order. */
  tools(): readonly ToolSchema[] {
    return this.sources.flatMap((source) => source.tools)
  }

  /** Names of the tools offered by the given sources. */
  static namesOf(sources: readonly LookupSource[]): ReadonlySet<string> {
    return new Set(sources.flatMap((source) => source.tools.map((tool) => tool.name)))
  }

  /**
   * Run one round: every call the model made in one response, in order. A call to a tool
   * the step does not allow, or beyond the per-round limit, is answered without running.
   *
   * @param calls - the model's tool calls.
   * @param allowed - names of the tools this step may run.
   * @param signal - cancels the lookups in flight.
   * @returns one result per call, in call order.
   */
  async runRound(calls: readonly ToolCall[], allowed: ReadonlySet<string>, signal: AbortSignal): Promise<LookupResult[]> {
    const outputs = await Promise.all(calls.map((call, position) => position < LIMIT.callsPerRound
      ? this.runOne(call, allowed, signal) : { output: REFUSAL.tooMany, ran: false }))
    // Kept in call order, so the limit cuts the same calls however the lookups finished.
    return calls.map((call, position) => {
      const room = LIMIT.totalChars - this.size
      if (room <= 0) return { callId: call.id, output: REFUSAL.exhausted }
      const result = outputs[position]
      const output = visibleOutput(result?.output ?? '', room)
      this.size += output.length
      const evidence = result?.ran ? { name: call.name, arguments: call.arguments, room, digest: outputDigest(output) } : undefined
      return { callId: call.id, output, ...(evidence !== undefined ? { evidence } : {}) }
    })
  }

  /**
   * Answer every call of a response that came after the step's rounds ran out.
   *
   * @param calls - the model's tool calls.
   * @returns one refusal per call.
   */
  static refuseAll(calls: readonly ToolCall[]): LookupResult[] {
    return calls.map((call) => ({ callId: call.id, output: REFUSAL.noRounds }))
  }

  private async runOne(call: ToolCall, allowed: ReadonlySet<string>, signal: AbortSignal): Promise<{ output: string; ran: boolean }> {
    const source = this.sources.find((candidate) => candidate.tools.some((tool) => tool.name === call.name))
    if (source === undefined) return { output: REFUSAL.unknown([...allowed]), ran: false }
    if (!allowed.has(call.name)) return { output: REFUSAL.notHere(call.name), ran: false }
    return { output: await source.run(call, signal), ran: true }
  }
}

/** Parse a tool-call argument object; anything else reads as no arguments. */
export function argsOf(raw: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(raw === '' ? '{}' : raw)
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  } catch {
    return {}
  }
}
