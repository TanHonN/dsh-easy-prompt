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
/** Composer scopes kept at once; the oldest is dropped beyond this limit. */
const MAX_SCOPES = 50;
/**
 * Per-composer memo matched against the exact draft body it answers.
 *
 * One entry per scope: only the latest draft can be retried from the composer, and
 * answers to an earlier, different draft do not apply to a new one.
 */
export class AnswerMemory {
    entries = new Map();
    /** Answers given for exactly this draft in this scope, if any. */
    recall(scope, draft) {
        const entry = this.entries.get(scope);
        return entry !== undefined && entry.draft === draft ? entry.memo : undefined;
    }
    /** Record answers for this draft, replacing the scope's previous entry. */
    remember(scope, draft, memo) {
        this.entries.delete(scope);
        this.entries.set(scope, { draft, memo });
        if (this.entries.size > MAX_SCOPES) {
            const oldest = this.entries.keys().next().value;
            if (oldest !== undefined)
                this.entries.delete(oldest);
        }
    }
    /** Drop this scope's answers (after a successful refinement). */
    forget(scope) {
        this.entries.delete(scope);
    }
}
//# sourceMappingURL=answer-memory.js.map