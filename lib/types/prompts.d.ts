/**
 * External prompt loading: behaviour lives in `prompts/*.md`, not in code, so a
 * user can retune the plugin without touching TypeScript.
 *
 * Shared prompts allow user overrides at the prompt root. Mode and native follow-up
 * templates use `new/`. Each then tries its packaged prompt if there is no override.
 *
 * @module dsh-easy-prompt/prompts
 */
import { type Mode } from './settings-fields.js';
import type { HistoryTurn } from './history.js';
/** Where a user may drop their own prompt overrides. */
export declare function userPromptDir(): string;
/** The always-loaded discipline layer. */
export declare function disciplinePrompt(): string;
/** One mode's template. */
export declare function modePrompt(mode: Mode): string;
/**
 * The instruction for asking native follow-up questions.
 *
 * @param maxQuestions - most questions the model may ask.
 * @returns the prompt text.
 */
export declare function questionsPrompt(maxQuestions: number): string;
/**
 * The instruction offering session lookups.
 *
 * @param maxRounds - most lookup rounds the rewrite may use.
 * @returns the prompt text.
 */
export declare function lookupPrompt(maxRounds: number): string;
/** The instruction for a draft that comes with attachments or earlier images. */
export declare function attachmentsPrompt(): string;
/** The instruction for the rewrite that folds the user's answers in. */
export declare function answersPrompt(): string;
/**
 * The system prompt for an Inspiration request.
 *
 * @param count - how many prompts one request asks for.
 * @returns the prompt text.
 */
export declare function inspirationPrompt(count: number): string;
/**
 * Assemble the system prompt for one call.
 *
 * @param mode - active mode.
 * @param extra - further instructions appended last (follow-up questions or answers).
 * @returns the system prompt text.
 */
export declare function buildSystemPrompt(mode: Mode, extra?: readonly string[]): string;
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
export declare function referenceBlock(tag: string, description: string, pronoun: 'it' | 'them', body: string): string;
/** Neutralize a literal frame tag so user text cannot break out of its frame. */
export declare function escapeClosingTag(text: string): string;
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
export declare function buildUserMessage(draft: string, contextBlock: string, extraClause: string, answersBlock?: string, feedback?: string): string;
/** One model-request content block (text, image, or file reference). */
type ContentBlock = unknown;
/**
 * The content blocks that follow the user-message text: images the user attached to the
 * turns kept as conversation context, then the attachments sent with this draft.
 *
 * @param turns - the turns carried in `<conversation_context>` (only these, so images
 *   follow exactly the same selection as the text context).
 * @param current - the draft's own attachments, already as model content blocks.
 * @returns labelled blocks, or [] when there is nothing to attach.
 */
export declare function buildAttachmentContent(turns: readonly HistoryTurn[], current: readonly ContentBlock[]): ContentBlock[];
export {};
