/**
 * Completion (candidate answers): options for answering a follow-up question.
 *
 * The user may ask for candidate answers to any question the refinement asked. The model replies in
 * the refinement's conversation with a `<candidate_answers>` block (see `prompts/completion.md`);
 * this module parses it and keeps every candidate answer proposed so far, so later requests for the
 * same question return only new candidate answers. Kept pure: parsing and bookkeeping only.
 *
 * @module dsh-easy-prompt/completion
 */

/** Where a candidate answer came from, as the model declared it. */
export const CANDIDATE_ANSWER_SOURCES = ['web', 'conversation', 'proposal'] as const
export type CandidateAnswerSource = typeof CANDIDATE_ANSWER_SOURCES[number]
/** The default source when a candidate answer's declared source is missing or unknown: the model's own proposal. */
const DEFAULT_SOURCE: CandidateAnswerSource = 'proposal'

/** One candidate answer offered to the user. */
export interface CandidateAnswer { readonly id: string; readonly text: string; readonly source: CandidateAnswerSource }

/** What one Completion request returns: new candidate answers or why none were found. */
export type CompletionOutcome =
  | { readonly ok: true; readonly candidateAnswers: readonly CandidateAnswer[] }
  | { readonly ok: false; readonly code: string; readonly message: string }

/** Asks for candidate answers for one question; `signal` cancels this request only. */
export type Completion = (questionId: string, signal: AbortSignal) => Promise<CompletionOutcome>

/** Tags that wrap candidate answers, and one candidate answer within them (its `source` attribute is optional). */
const BLOCK_RE = /<candidate_answers>([\s\S]*?)<\/candidate_answers>/gi
const CANDIDATE_ANSWER_RE = /<candidate_answer(?:\s+source\s*=\s*["']?([a-z]+)["']?)?\s*>([\s\S]*?)<\/candidate_answer>/gi

/** Infix of a candidate answer id: `<questionId>-answer-<n>`. */
const CANDIDATE_ANSWER_ID_INFIX = '-answer-'

/** One parsed candidate answer, before it is given an id. */
export interface ParsedCandidateAnswer { readonly text: string; readonly source: CandidateAnswerSource }

/**
 * Read the candidate answers out of a model reply.
 *
 * @param raw - the model reply.
 * @returns the non-empty candidate answers in reply order; [] when the reply holds no `<candidate_answers>` block.
 */
export function parseCandidateAnswers(raw: string): ParsedCandidateAnswer[] {
  const candidateAnswers: ParsedCandidateAnswer[] = []
  for (const block of raw.matchAll(BLOCK_RE)) {
    for (const item of (block[1] ?? '').matchAll(CANDIDATE_ANSWER_RE)) {
      const text = (item[2] ?? '').trim()
      const declared = (item[1] ?? '').toLowerCase()
      if (text !== '') candidateAnswers.push({ text, source: (CANDIDATE_ANSWER_SOURCES as readonly string[]).includes(declared) ? declared as CandidateAnswerSource : DEFAULT_SOURCE })
    }
  }
  return candidateAnswers
}

/** Comparison form of a candidate answer: case and whitespace do not make an answer new. */
function sameCandidateAnswerKey(text: string): string {
  return text.toLowerCase().replace(/\s+/gu, ' ').trim()
}

/** Every candidate answer proposed in one refinement, per question. */
export class CandidateAnswerBook {
  private readonly byQuestion = new Map<string, CandidateAnswer[]>()

  /** Whether candidate answers were already proposed for a question. */
  has(questionId: string): boolean {
    return (this.byQuestion.get(questionId)?.length ?? 0) > 0
  }

  /**
   * Keep candidate answers that are new for a question, up to `max`.
   *
   * @param questionId - the question these candidate answers answer.
   * @param parsed - candidate answers read from one reply.
   * @param max - the most candidate answers to keep from this reply.
   * @returns the new candidate answers with their ids, possibly none.
   */
  add(questionId: string, parsed: readonly ParsedCandidateAnswer[], max: number): CandidateAnswer[] {
    const kept = this.byQuestion.get(questionId) ?? []
    const seen = new Set(kept.map((candidateAnswer) => sameCandidateAnswerKey(candidateAnswer.text)))
    const fresh: CandidateAnswer[] = []
    for (const candidateAnswer of parsed) {
      if (fresh.length >= max) break
      const key = sameCandidateAnswerKey(candidateAnswer.text)
      if (seen.has(key)) continue
      seen.add(key)
      fresh.push({ id: questionId + CANDIDATE_ANSWER_ID_INFIX + String(kept.length + fresh.length + 1), text: candidateAnswer.text, source: candidateAnswer.source })
    }
    this.byQuestion.set(questionId, [...kept, ...fresh])
    return fresh
  }
}
