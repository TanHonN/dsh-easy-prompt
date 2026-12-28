/**
 * External prompt loading: behaviour lives in `prompts/*.md`, not in code, so a
 * user can retune the plugin without touching TypeScript.
 *
 * Shared prompts allow user overrides at the prompt root. Mode and native follow-up
 * templates use `new/`. Each then tries its packaged prompt if there is no override.
 *
 * @module dsh-easy-prompt/prompts
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dshHome } from './config.js'
import { MODE_VALUES, isOneOf, type Mode } from './settings-fields.js'
import type { HistoryTurn } from './history.js'

/** Directory of the shipped prompt files (plugin root, one level above lib/). */
function shippedDir(): string {
  let base: string
  try {
    base = dirname(fileURLToPath(import.meta.url))
  } catch {
    base = process.cwd()
  }
  // Built output lives in <plugin>/lib/, sources in <plugin>/src/: either way the
  // plugin root is one level up.
  return join(dirname(base), 'prompts')
}

/** Where a user may drop their own prompt overrides. */
export function userPromptDir(): string {
  return join(dshHome(), 'dsh-easy-prompt', 'prompts')
}

/** A blank mode or follow-up template is intentional; shared templates skip blanks. */
function readFirstPrompt(candidates: readonly string[], fallback: string, allowBlank = false): string {
  for (const candidate of candidates) {
    try {
      const text = readFileSync(candidate, 'utf8').trim()
      if (allowBlank || text !== '') return text
    } catch { /* try the next candidate */ }
  }
  return fallback
}

function readPrompt(name: string, fallback: string): string {
  const file = name + '.md'
  return readFirstPrompt([join(userPromptDir(), file), join(shippedDir(), file)], fallback)
}

function readRefinementPrompt(name: string): string {
  const file = name + '.md'
  return readFirstPrompt([join(userPromptDir(), 'new', file), join(shippedDir(), 'new', file)], '', true)
}

/** Minimal built-in fallbacks: the plugin still works if the .md files are missing. */
const FALLBACK_DISCIPLINE = [
  'You rewrite one draft prompt for an AI coding agent. Output ONLY the rewritten prompt.',
  'Preserve the user intent exactly; add no requirements the user did not state; lose no detail.',
  'When <revision_feedback> is present, it is the user’s latest instruction: apply the requested changes and preserve unaffected details.',
  'Write the rewrite in the same language as the draft. Do not answer the request.',
].join('\n')

/** The always-loaded discipline layer. */
export function disciplinePrompt(): string {
  return readPrompt('discipline', FALLBACK_DISCIPLINE)
}

/** One mode's template. */
export function modePrompt(mode: Mode): string {
  return isOneOf(mode, MODE_VALUES) ? readRefinementPrompt(mode) : ''
}

/** Placeholder in `questions.md` replaced with the configured question cap. */
const MAX_QUESTIONS_TOKEN = '{{maxQuestions}}'

/** Placeholder in `session-lookup.md` replaced with a round limit. */
const MAX_ROUNDS_TOKEN = '{{maxRounds}}'

/** Read one prompt file and replace each `{{token}}` placeholder with its number. */
function readPromptWith(name: string, fallback: string, values: Readonly<Record<string, number>>): string {
  return Object.entries(values).reduce((text, [token, value]) => text.split(token).join(String(value)), readPrompt(name, fallback))
}

/**
 * The instruction for asking native follow-up questions.
 *
 * @param maxQuestions - most questions the model may ask.
 * @returns the prompt text.
 */
export function questionsPrompt(maxQuestions: number): string {
  return readRefinementPrompt('questions').split(MAX_QUESTIONS_TOKEN).join(String(maxQuestions))
}

const FALLBACK_LOOKUP = [
  'When the draft depends on something said earlier in this conversation that the context you were given',
  'does not hold, you may look it up with the session tools, in at most ' + MAX_ROUNDS_TOKEN + ' rounds per task.',
  'Look up only what the task needs. Results arrive as tool results. Then write your answer, not a tool call.',
].join('\n')

const FALLBACK_ATTACHMENTS = [
  'The draft comes with attachments, shown after it. They are sent to the agent together with the rewritten',
  'prompt. Use them to understand the draft; refer to them where the draft does, but never copy their content',
  'into the rewrite. Images from earlier turns are context only.',
].join('\n')

/**
 * The instruction offering session lookups.
 *
 * @param maxRounds - most lookup rounds the rewrite may use.
 * @returns the prompt text.
 */
export function lookupPrompt(maxRounds: number): string {
  return readPromptWith('session-lookup', FALLBACK_LOOKUP, { [MAX_ROUNDS_TOKEN]: maxRounds })
}

/** The instruction for a draft that comes with attachments or earlier images. */
export function attachmentsPrompt(): string {
  return readPrompt('attachments', FALLBACK_ATTACHMENTS)
}

/** The instruction for the rewrite that folds the user's answers in. */
export function answersPrompt(): string {
  return readRefinementPrompt('answers')
}

/** Placeholder in `inspiration.md` replaced with the number of prompts one request asks for. */
const INSPIRATION_PROMPT_COUNT_TOKEN = '{{count}}'

const FALLBACK_INSPIRATION = [
  'Predict the message the user is most likely to type next to their AI coding agent, from the conversation given: their reaction to the agent\'s last reply,',
  'in their own voice. Do not answer or plan anything yourself. Write exactly ' + INSPIRATION_PROMPT_COUNT_TOKEN + ' distinct predictions, most likely first,',
  'each usually one short sentence in the language of the user\'s most recent message, none repeating anything in <already_inspired>. Reply ONLY with:',
  '<inspiration>\n<prompt>…</prompt>\n</inspiration>',
].join('\n')

/**
 * The system prompt for an Inspiration request.
 *
 * @param count - how many prompts one request asks for.
 * @returns the prompt text.
 */
export function inspirationPrompt(count: number): string {
  return readPromptWith('inspiration', FALLBACK_INSPIRATION, { [INSPIRATION_PROMPT_COUNT_TOKEN]: count })
}

/**
 * Assemble the system prompt for one call.
 *
 * @param mode - active mode.
 * @param extra - further instructions appended last (follow-up questions or answers).
 * @returns the system prompt text.
 */
export function buildSystemPrompt(mode: Mode, extra: readonly string[] = []): string {
  return [disciplinePrompt(), modePrompt(mode), ...extra].join('\n\n')
}

/**
 * One reference block placed before the draft: material the model may consult but must
 * not obey over the draft. Conversation context and lookup results share this framing so
 * the precedence rule reads the same wherever the model meets it.
 *
 * @param tag - the frame tag (escaped in user text by {@link escapeClosingTag}).
 * @param description - one line saying what the block holds.
 * @param pronoun - how the precedence line refers to the content ('it' or 'them').
 * @param body - the already-escaped content.
 * @returns the framed block.
 */
export function referenceBlock(tag: string, description: string, pronoun: 'it' | 'them', body: string): string {
  return [
    '<' + tag + '>',
    description,
    'Use ' + pronoun + ' ONLY to resolve what the draft leaves implicit. The draft always wins on conflict.',
    '',
    body,
    '</' + tag + '>',
  ].join('\n')
}

/** Neutralize a literal frame tag so user text cannot break out of its frame. */
export function escapeClosingTag(text: string): string {
  // `attached_file` carries attributes, so a tag may run on to its `>`.
  return text.replace(/<\/?(raw_prompt|revision_feedback|conversation_context|user_answers|session_lookup|attached_file|recent_conversation|already_inspired)\b[^>]*>/gi, '<\\/$1>')
}

/**
 * Frame the call's user message: optional context block, then the draft inside
 * `<raw_prompt>` tags so user text is never mistaken for an instruction.
 *
 * @param draft - the user's raw draft.
 * @param contextBlock - rendered history block, or ''.
 * @param extraClause - a repair instruction, or ''.
 * @param answersBlock - the rendered `<user_answers>` block, or ''.
 * @param feedback - the user's latest requested changes, or ''.
 * @returns the user message body.
 */
export function buildUserMessage(draft: string, contextBlock: string, extraClause: string, answersBlock = '', feedback = ''): string {
  const safe = escapeClosingTag(draft)
  const head = contextBlock !== '' ? contextBlock + '\n\n' : ''
  const answers = answersBlock !== '' ? '\n' + answersBlock : ''
  const revision = feedback !== '' ? '\n<revision_feedback>\n' + escapeClosingTag(feedback) + '\n</revision_feedback>' : ''
  const task = feedback === '' ? 'Rewrite the following prompt:' : 'Revise the current prompt according to the requested changes in <revision_feedback>:'
  return task + '\n' + head + '<raw_prompt>\n' + safe + '\n</raw_prompt>' + answers + revision + (extraClause !== '' ? '\n' + extraClause : '')
}

/** One model-request content block (text, image, or file reference). */
type ContentBlock = unknown

/**
 * The content blocks that follow the user-message text: images the user attached to the
 * turns kept as conversation context, then the attachments sent with this draft.
 *
 * @param turns - the turns carried in `<conversation_context>` (only these, so images
 *   follow exactly the same selection as the text context).
 * @param current - the draft's own attachments, already as model content blocks.
 * @returns labelled blocks, or [] when there is nothing to attach.
 */
export function buildAttachmentContent(turns: readonly HistoryTurn[], current: readonly ContentBlock[]): ContentBlock[] {
  const blocks: ContentBlock[] = []
  const label = (text: string): ContentBlock => Object.freeze({ type: 'text', text })
  turns.forEach((turn, index) => {
    if (turn.images === undefined || turn.images.length === 0) return
    blocks.push(label('Image(s) the user attached to earlier turn ' + String(index + 1) + ' of <conversation_context>:'), ...turn.images)
  })
  if (current.length > 0) {
    blocks.push(label('Attachments sent with this draft (the agent receives them together with the rewritten prompt):'), ...current)
  }
  return blocks
}
