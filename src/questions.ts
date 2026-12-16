/**
 * Pair and format answers from the DSH native follow-up card for refinement and retry.
 *
 * @module dsh-easy-prompt/questions
 */

import { escapeClosingTag } from './prompts.js'

/** Prefix of the question ids sent to the ask-user seam (`q1`, `q2`, …). */
const QUESTION_ID_PREFIX = 'q'

/** Id of the question at one position. */
export function questionId(index: number): string {
  return QUESTION_ID_PREFIX + String(index + 1)
}

/** One answered question. */
export interface AnsweredQuestion {
  readonly question: string
  readonly answer: string
}

/**
 * An answer batch in the shape of DSH's native ask-user seam (`@deepseek-ai/dsh-user-questions`).
 */
export interface SeamAnswer {
  readonly answers?: readonly { readonly id?: unknown; readonly selected?: unknown; readonly custom?: unknown }[]
}

/** Marker of one part of an answer made of several parts. */
const PART_BULLET = '- '

/**
 * Pair the asked questions with the user's answers, dropping skipped ones.
 *
 * An answer may combine selected options with the user's own words. One part is used as it is;
 * several are listed one per line, with selected options first.
 *
 * @param questions - questions in ask order.
 * @param answer - the answer UI's reply.
 * @returns the answered questions, in ask order.
 */
export function answeredQuestions(questions: readonly string[], answer: SeamAnswer): AnsweredQuestion[] {
  const out: AnsweredQuestion[] = []
  questions.forEach((question, index) => {
    const item = answer.answers?.find((entry) => entry.id === questionId(index))
    if (item === undefined) return
    const custom = typeof item.custom === 'string' ? item.custom.trim() : ''
    const selected = Array.isArray(item.selected) ? item.selected.filter((s): s is string => typeof s === 'string' && s.trim() !== '').map((s) => s.trim()) : []
    const parts = custom !== '' ? [...selected, custom] : selected
    if (parts.length === 0) return
    out.push({ question, answer: parts.length === 1 ? parts[0]! : parts.map((part) => PART_BULLET + part).join('\n') })
  })
  return out
}

/**
 * Render the answers for the rewrite call's user message.
 *
 * @param answered - answered questions.
 * @returns the `<user_answers>` block, or '' when there are none.
 */
export function formatAnswers(answered: readonly AnsweredQuestion[]): string {
  if (answered.length === 0) return ''
  // The answers are user text inside a frame: they must not be able to close it. An answer
  // made of several parts is a list, which starts on its own line.
  const lines = answered.map((a) => 'Q: ' + escapeClosingTag(a.question) + '\nA:' + (a.answer.includes('\n') ? '\n' : ' ') + escapeClosingTag(a.answer))
  return '<user_answers>\n' + lines.join('\n\n') + '\n</user_answers>'
}
