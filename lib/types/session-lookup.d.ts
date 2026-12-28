/**
 * Session lookups: two small tools the refinement model may call when the draft depends
 * on something said earlier in the conversation that the attached context does not hold.
 *
 * Only what the user typed and what the assistant replied is searchable, through the same
 * message filter as the smart-context path (`speakerOf` in history.ts): tool results and
 * injected context never reach the refinement model (user decision).
 *
 * The results go back to the model as tool results in the refinement's own conversation
 * (refine-chat.ts), where every later call of the refinement still sees them.
 *
 * @module dsh-easy-prompt/session-lookup
 */
import type { ToolCall, ToolSchema } from './llm-call.js';
import { type LookupEvidence, type LookupSource } from './lookups.js';
/** Tool names, as the model sees them. */
export declare const SEARCH_TOOL = "search_session";
export declare const READ_TOOL = "read_session_messages";
/** The tool schemas offered while lookup rounds remain. */
export declare const LOOKUP_TOOLS: readonly ToolSchema[];
/** Loads the conversation's messages (any message shape `speakerOf` understands). */
export type MessageLoader = (signal?: AbortSignal) => Promise<unknown>;
/** A host read may supply degraded messages for lookups but not for verifying cached answers. */
export interface TranscriptRead {
    readonly messages: unknown;
    readonly source: 'log' | 'live' | undefined;
}
export interface LookupReferences {
    readonly source: NonNullable<TranscriptRead['source']> | 'direct';
    readonly results: readonly LookupEvidence[];
}
/**
 * The conversation's earlier messages as a lookup source. The transcript is loaded once
 * per refinement, on the first lookup.
 */
export declare class SessionLookup implements LookupSource {
    private readonly load;
    readonly tools: readonly ToolSchema[];
    private transcript;
    private source;
    /** @param load - reads the conversation; called at most once, on the first lookup. */
    constructor(load: MessageLoader);
    /** Run one search or read call. */
    run(call: ToolCall, signal?: AbortSignal): Promise<string>;
    /** Unavailable or degraded transcripts cannot serve as cache evidence. */
    references(results: readonly LookupEvidence[]): LookupReferences | undefined;
    /** Reproduce the earlier visible results as a group, or return none if any dependency changed. */
    replayVerified(references: LookupReferences, signal: AbortSignal): Promise<string[] | undefined>;
    private read;
    private entries;
}
/**
 * The messages of a raw session log (`sessionQuery.readSession().events`), oldest first.
 * The log keeps messages a compaction has since summarized away, which the live derived
 * surface no longer holds; `speakerOf` later drops everything but the user's and the
 * model's own messages.
 *
 * @param events - logged session events, or anything else.
 * @returns the message of every user and assistant message event.
 */
export declare function messagesOfLog(events: unknown): unknown[];
