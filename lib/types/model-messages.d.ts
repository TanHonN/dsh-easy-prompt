/** Frozen host messages and assembly of streamed reply blocks for replay. */
import type { Route, StreamChunk, ToolCall } from './llm-call.js';
/** One finished content block as an adapter reports it. */
export interface StreamBlock {
    readonly type?: string;
    readonly text?: string;
    readonly id?: string;
    readonly name?: string;
    readonly arguments?: string;
}
/**
 * Build one user message, shape-complete for the host's `Message` contract without
 * importing the constructor.
 *
 * @param text - the full user-message body.
 * @param extra - content blocks that follow the text (images, attached files).
 * @returns a frozen user message.
 */
export declare function userMessage(text: string, extra?: readonly unknown[]): unknown;
/**
 * Build an assistant message holding only text: a reply re-sent without its tool calls
 * or reasoning, to a route that takes no tools.
 *
 * @param route - the route that produced the reply.
 * @param text - the reply's visible text.
 * @returns a frozen assistant message.
 */
export declare function assistantTextMessage(route: Route, text: string): unknown;
/**
 * Build the tool-role message answering one tool call of the previous assistant reply.
 *
 * @param callId - id of the call it answers.
 * @param text - the tool output.
 * @returns a frozen tool-result message.
 */
export declare function toolResultMessage(callId: string, text: string): unknown;
/**
 * Every block of one response, assembled from its deltas, in first-seen stream order.
 *
 * The whole response is kept, reasoning included, because it goes back to the model as
 * the assistant turn of the next call: a provider replays thinking from it, and the
 * finish chunk's replay envelope lists its entries in exactly this first-seen block order.
 * Blocks are keyed by kind and index: a compliant stream gives each index one kind, so
 * this matches the host's own assembly, while a stream that reuses an index across kinds
 * still keeps both blocks instead of gluing a tool call's arguments onto text.
 */
export declare class ReplyAssembler {
    private readonly blocks;
    /** Feed one chunk; anything but a delta or a finished block is ignored. */
    push(chunk: StreamChunk): void;
    /** The visible text of the response. */
    text(): string;
    /** The tool calls of the response, in stream order. */
    toolCalls(): ToolCall[];
    /**
     * The response as an assistant message.
     *
     * @param route - the route that produced it (the message's model source).
     * @param replayState - the finish chunk's replay envelope, when the adapter sent one.
     */
    message(route: Route, replayState: unknown): unknown;
    /** Blocks in first-seen order, finished blocks read through. */
    private list;
    private at;
}
