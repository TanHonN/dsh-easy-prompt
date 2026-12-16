/** Active rewrites, keyed by the caller's composer scope rather than by session alone. */
import { type ImproveOutcome } from './orchestrate.js';
export declare class Refinements {
    private readonly active;
    /** A newer request in the same scope replaces this run; sessionless requests never replace one another. */
    start(scope: string | undefined, signal: AbortSignal, refine: (signal: AbortSignal) => Promise<ImproveOutcome>): Promise<ImproveOutcome>;
    /** End every active rewrite on plugin teardown. */
    dispose(): void;
}
