/**
 * One refinement as one model conversation.
 *
 * Rewrite, follow-up and repair calls append to one conversation. Unless the route
 * falls back to tool-free messages, the instructions and tools stay fixed, and earlier
 * messages are sent unchanged as a cacheable prefix.
 *
 * A step that fails or is cancelled is taken out again, so the conversation only ever holds
 * finished exchanges (a tool call without its result would make the next request invalid).
 *
 * @module dsh-easy-prompt/refine-chat
 */
import type { ResolvedConfig } from './config.js';
import type { ConversationEffort } from './settings-fields.js';
import { type CallResult, type LlmFace, type Route, type TokenUsage } from './llm-call.js';
import { Lookups, type LookupEvidence, type RoundBudget } from './lookups.js';
import { type NativeQuestions } from './native-questions.js';
/** Token use of a whole refinement, in the plugin's report format. */
export interface UsageReport {
    /** Input tokens that missed the cache: uncached input plus input written to the cache. */
    readonly input: number;
    /** Input tokens read from the cache. */
    readonly cached: number;
    readonly output: number;
}
/** Sums the usage of every call; a call whose adapter reported none adds nothing. */
export declare class UsageTally {
    private input;
    private cached;
    private output;
    private reported;
    add(usage: TokenUsage | undefined): void;
    /** The totals, or undefined when no call reported usage. */
    report(): UsageReport | undefined;
}
/** One user turn: its text and any content blocks after it (images, attached files). */
export interface Turn {
    readonly text: string;
    readonly content?: readonly unknown[];
}
/** What a refinement's conversation is fixed to when it starts. */
export interface ChatSetup {
    readonly llm: LlmFace;
    readonly route: Route;
    readonly conversationEffort?: ConversationEffort | undefined;
    readonly config: ResolvedConfig;
    /** The system prompt, given whether the conversation offers tools. */
    readonly system: (withTools: boolean) => string;
    /** Every lookup the conversation offers; their tools are declared on every call. */
    readonly lookups: Lookups;
    readonly questions?: NativeQuestions | undefined;
}
/** The append-only conversation of one refinement. */
export declare class RefineChat {
    private readonly setup;
    readonly usage: UsageTally;
    private readonly steps;
    private withTools;
    /** Steps run one at a time: a step must find the conversation as the previous one left it. */
    private queue;
    constructor(setup: ChatSetup);
    /** Lookups already sent to the model; the reply that is currently asking is not recorded yet. */
    lookupEvidence(): LookupEvidence[];
    /**
     * Run a user turn and replay the results of its lookups and native question batches before
     * taking the final text. Native questions use their own budget and can only run in the
     * initial rewrite. A lookup past its budget gets one reply without tools to finish.
     *
     * @param turn - the user turn that opens the step.
     * @param budget - lookup rounds this step may use.
     * @param allowed - names of the tools this step may run.
     * @param signal - cancels the step; the conversation is then left as it was before it.
     * @param allowQuestions - whether this step may display native questions.
     * @returns the final reply, or the failure.
     */
    step(turn: Turn, budget: RoundBudget, allowed: ReadonlySet<string>, signal: AbortSignal, allowQuestions?: boolean): Promise<CallResult>;
    private run;
    /** Run the lookups before waiting for one native batch, but replay results in model-call order. */
    private runMixedToolRound;
    private record;
    /** One call over the conversation so far. */
    private call;
    /** The conversation with its tool calls and results, exactly as earlier calls sent it. */
    private nativeMessages;
    /**
     * The conversation for a route that takes no tools: each step's lookup results inlined
     * into its user turn, and a reply that called tools as plain text. Each part is built once
     * (no tool exchange can be added once tools are off), so later calls repeat it unchanged.
     */
    private plainMessages;
    /** A step's user turn with the results of its lookups appended as a reference block. */
    private inlineLookups;
}
