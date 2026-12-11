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
export declare const CANDIDATE_ANSWER_SOURCES: readonly ["web", "conversation", "proposal"];
export type CandidateAnswerSource = typeof CANDIDATE_ANSWER_SOURCES[number];
/** One candidate answer offered to the user. */
export interface CandidateAnswer {
    readonly id: string;
    readonly text: string;
    readonly source: CandidateAnswerSource;
}
/** What one Completion request returns: new candidate answers or why none were found. */
export type CompletionOutcome = {
    readonly ok: true;
    readonly candidateAnswers: readonly CandidateAnswer[];
} | {
    readonly ok: false;
    readonly code: string;
    readonly message: string;
};
/** Asks for candidate answers for one question; `signal` cancels this request only. */
export type Completion = (questionId: string, signal: AbortSignal) => Promise<CompletionOutcome>;
/** One parsed candidate answer, before it is given an id. */
export interface ParsedCandidateAnswer {
    readonly text: string;
    readonly source: CandidateAnswerSource;
}
/**
 * Read the candidate answers out of a model reply.
 *
 * @param raw - the model reply.
 * @returns the non-empty candidate answers in reply order; [] when the reply holds no `<candidate_answers>` block.
 */
export declare function parseCandidateAnswers(raw: string): ParsedCandidateAnswer[];
/** Every candidate answer proposed in one refinement, per question. */
export declare class CandidateAnswerBook {
    private readonly byQuestion;
    /** Whether candidate answers were already proposed for a question. */
    has(questionId: string): boolean;
    /**
     * Keep candidate answers that are new for a question, up to `max`.
     *
     * @param questionId - the question these candidate answers answer.
     * @param parsed - candidate answers read from one reply.
     * @param max - the most candidate answers to keep from this reply.
     * @returns the new candidate answers with their ids, possibly none.
     */
    add(questionId: string, parsed: readonly ParsedCandidateAnswer[], max: number): CandidateAnswer[];
}
