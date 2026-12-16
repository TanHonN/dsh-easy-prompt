/**
 * Pair and format answers from the DSH native follow-up card for refinement and retry.
 *
 * @module dsh-easy-prompt/questions
 */
/** Id of the question at one position. */
export declare function questionId(index: number): string;
/** One answered question. */
export interface AnsweredQuestion {
    readonly question: string;
    readonly answer: string;
}
/**
 * An answer batch in the shape of DSH's native ask-user seam (`@deepseek-ai/dsh-user-questions`).
 */
export interface SeamAnswer {
    readonly answers?: readonly {
        readonly id?: unknown;
        readonly selected?: unknown;
        readonly custom?: unknown;
    }[];
}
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
export declare function answeredQuestions(questions: readonly string[], answer: SeamAnswer): AnsweredQuestion[];
/**
 * Render the answers for the rewrite call's user message.
 *
 * @param answered - answered questions.
 * @returns the `<user_answers>` block, or '' when there are none.
 */
export declare function formatAnswers(answered: readonly AnsweredQuestion[]): string;
