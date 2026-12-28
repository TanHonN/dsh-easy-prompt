/**
 * Follow-up answers kept across a failed refinement, so a retry does not ask again.
 *
 * Answering the question card is the costly part of a refinement for the user; a
 * later failure (timeout, upstream error, length refusal, cancel) used to throw those
 * answers away. The orchestrator records them here once given and drops them when a
 * refinement in that composer scope succeeds.
 *
 * @module dsh-easy-prompt/answer-memory
 */

import type { AnsweredQuestion } from './questions.js'
import type { LookupReferences } from './session-lookup.js'

/** What one refinement learned from the user. */
export interface AnswerMemo {
  /** Questions the model asked (reported back in the certificate). */
  readonly asked: number
  /** The answered ones, in ask order; never empty. */
  readonly answered: readonly AnsweredQuestion[]
  /** Lookups the model had already seen when it asked these questions. */
  readonly lookups?: LookupReferences
}

/** Composer scopes kept at once; the oldest is dropped beyond this limit. */
const MAX_SCOPES = 50

interface AnswerReferences {
  readonly attachments: string
  readonly history: string
}

const NO_REFERENCES: AnswerReferences = Object.freeze({ attachments: '', history: '' })

/**
 * Per-composer memo matched against the draft body, feedback, attachments, and supplied history.
 *
 * One entry per scope: only the latest draft can be retried from the composer, and
 * answers to an earlier, different draft do not apply to a new one.
 */
export class AnswerMemory {
  private readonly entries = new Map<string, {
    readonly draft: string; readonly feedback: string; readonly references: AnswerReferences; readonly memo: AnswerMemo
  }>()

  /** Answers given for exactly these inputs in this scope, if any. */
  recall(scope: string, draft: string, feedback = '', references = NO_REFERENCES): AnswerMemo | undefined {
    const entry = this.entries.get(scope)
    return entry !== undefined && entry.draft === draft && entry.feedback === feedback
      && entry.references.attachments === references.attachments
      && entry.references.history === references.history ? entry.memo : undefined
  }

  /** Record answers for this draft, replacing the scope's previous entry. */
  remember(scope: string, draft: string, memo: AnswerMemo, feedback = '', references = NO_REFERENCES): void {
    this.entries.delete(scope)
    this.entries.set(scope, { draft, feedback, references, memo })
    if (this.entries.size > MAX_SCOPES) {
      const oldest = this.entries.keys().next().value
      if (oldest !== undefined) this.entries.delete(oldest)
    }
  }

  /** Drop this scope's answers (after a successful refinement). */
  forget(scope: string): void {
    this.entries.delete(scope)
  }
}
