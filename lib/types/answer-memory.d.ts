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
import type { AnsweredQuestion } from './questions.js';
import type { LookupReferences } from './session-lookup.js';
/** What one refinement learned from the user. */
export interface AnswerMemo {
    /** Questions the model asked (reported back in the certificate). */
    readonly asked: number;
    /** The answered ones, in ask order; never empty. */
    readonly answered: readonly AnsweredQuestion[];
    /** Lookups the model had already seen when it asked these questions. */
    readonly lookups?: LookupReferences;
}
interface AnswerReferences {
    readonly attachments: string;
    readonly history: string;
}
/**
 * Per-composer memo matched against the draft body, feedback, attachments, and supplied history.
 *
 * One entry per scope: only the latest draft can be retried from the composer, and
 * answers to an earlier, different draft do not apply to a new one.
 */
export declare class AnswerMemory {
    private readonly entries;
    /** Answers given for exactly these inputs in this scope, if any. */
    recall(scope: string, draft: string, feedback?: string, references?: AnswerReferences): AnswerMemo | undefined;
    /** Record answers for this draft, replacing the scope's previous entry. */
    remember(scope: string, draft: string, memo: AnswerMemo, feedback?: string, references?: AnswerReferences): void;
    /** Drop this scope's answers (after a successful refinement). */
    forget(scope: string): void;
}
export {};
