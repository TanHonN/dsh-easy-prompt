/**
 * Lookups the refinement model may run over the conversation's earlier messages (session-lookup.ts).
 *
 * A round is one model response that calls tools; every call in it runs and its output
 * goes back to the model as a tool result in the refinement's conversation (refine-chat.ts).
 *
 * @module dsh-easy-prompt/lookups
 */
import type { ToolCall, ToolSchema } from './llm-call.js';
/** One kind of lookup: the tools it offers and how it runs one call of them. */
export interface LookupSource {
    readonly tools: readonly ToolSchema[];
    /**
     * Run one call of one of this source's tools.
     * @returns the tool output; a failure is reported as text, never thrown.
     */
    run(call: ToolCall, signal: AbortSignal): Promise<string>;
}
/** One tool call's output, keyed by the call it answers. */
export interface LookupResult {
    readonly callId: string;
    readonly output: string;
    readonly evidence?: LookupEvidence;
}
/** Replay only the part of a real lookup that was visible to the model. */
export interface LookupEvidence {
    readonly name: string;
    readonly arguments: string;
    readonly room: number;
    readonly digest: string;
}
/** Recover the exact previously visible output only when it still matches. */
export declare function verifiedLookupOutput(evidence: LookupEvidence, text: string): string | undefined;
/** Lookup rounds one budget may still use. */
export declare class RoundBudget {
    private readonly max;
    private used;
    constructor(max: number);
    /** Rounds left. */
    left(): number;
    /** Rounds taken so far. */
    spent(): number;
    /** Take one round. */
    spend(): void;
}
/** Every lookup source of one refinement, behind one tool list. */
export declare class Lookups {
    private readonly sources;
    /** Lookup output kept so far, in characters. */
    private size;
    constructor(sources: readonly LookupSource[], replayed?: readonly string[]);
    /** The tools of every source, in source order. */
    tools(): readonly ToolSchema[];
    /** Names of the tools offered by the given sources. */
    static namesOf(sources: readonly LookupSource[]): ReadonlySet<string>;
    /**
     * Run one round: every call the model made in one response, in order. A call to a tool
     * the step does not allow, or beyond the per-round limit, is answered without running.
     *
     * @param calls - the model's tool calls.
     * @param allowed - names of the tools this step may run.
     * @param signal - cancels the lookups in flight.
     * @returns one result per call, in call order.
     */
    runRound(calls: readonly ToolCall[], allowed: ReadonlySet<string>, signal: AbortSignal): Promise<LookupResult[]>;
    /**
     * Answer every call of a response that came after the step's rounds ran out.
     *
     * @param calls - the model's tool calls.
     * @returns one refusal per call.
     */
    static refuseAll(calls: readonly ToolCall[]): LookupResult[];
    private runOne;
}
/** Parse a tool-call argument object; anything else reads as no arguments. */
export declare function argsOf(raw: string): Record<string, unknown>;
