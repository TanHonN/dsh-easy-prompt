/**
 * Inspiration prompts for the message the user is most likely to type next, read
 * from the latest turns of the conversation and written in the user's voice. Offered while the
 * composer is empty, in every mode.
 *
 * One model call per generation, with the latest turns as context and no tools. Inspiration
 * belong to one point of the conversation (its {@link conversationKey}):
 * asking again for the same point returns the ones already made, asking for more avoids all of
 * them, and a new agent reply starts afresh. {@link InspirationBook} keeps them per session, so the
 * automatic run after an agent reply and the user's click share one result.
 *
 * @module dsh-easy-prompt/inspiration
 */
import type { ResolvedConfig } from './config.js';
import { type LlmFace, type Route } from './llm-call.js';
import { type ImproveErr } from './orchestrate.js';
/** Inspiration per request (user decision: two, one row of the popover's cards). */
export declare const INSPIRATION_PROMPT_COUNT = 2;
/** Inspiration for one point of a conversation. */
export interface Inspiration {
    /** The conversation point they were made for. */
    readonly key: string;
    /** Every prompt made for it, oldest first. */
    readonly prompts: readonly string[];
}
/** What a request returns. */
export type InspirationOutcome = {
    readonly ok: true;
} & Inspiration | ImproveErr;
/** Everything one generation needs from the host. */
export interface InspirationContext {
    readonly llm: LlmFace;
    readonly route: Route;
    readonly config: ResolvedConfig;
    /** The session's messages (derived), oldest first. */
    readonly messages: unknown;
}
/**
 * Identity of the conversation's latest point: how many messages the user and the agent have
 * exchanged, and the last of them. A new agent reply changes it; tool traffic does not.
 *
 * @param messages - the session's messages, any shape `speakerOf` understands.
 * @returns the key, or '' when the user and the agent have not exchanged anything yet.
 */
export declare function conversationKey(messages: unknown): string;
/**
 * Read the prompts out of a model reply.
 *
 * @param raw - the model reply.
 * @param avoid - prompts already made; a repeat (ignoring case and spacing) is dropped.
 * @param max - most prompts to keep.
 * @returns new, distinct, single-line prompts in reply order.
 */
export declare function parseInspiration(raw: string, avoid: readonly string[], max: number): string[];
/** Inspiration prompts per session, for one plugin instance. */
export declare class InspirationBook {
    private readonly entries;
    private readonly stop;
    /**
     * The prompts made for the conversation's current point, or none.
     *
     * @param sessionId - the session.
     * @param key - its current {@link conversationKey}.
     * @returns them, waiting for a generation still running; undefined when none were made.
     */
    peek(sessionId: string, key: string): Promise<InspirationOutcome | undefined>;
    /**
     * The prompts for the conversation's current point. With `more`, or when none were made
     * yet, the model is asked for new ones (avoiding every earlier one); otherwise the ones made
     * are returned as they are. Requests for one point share one generation.
     *
     * @param sessionId - the session.
     * @param context - what a generation needs; its messages decide the point.
     * @param more - ask for new prompts even when some exist.
     * @param signal - the caller leaving; a shared generation keeps running for the others.
     * @returns every prompt for the point, or why there are none (earlier ones are kept).
     */
    request(sessionId: string, context: InspirationContext, more: boolean, signal: AbortSignal): Promise<InspirationOutcome>;
    /**
     * New prompts for a "more" request. One that arrives while a generation for the same point
     * is running (the automatic one after an agent reply, or a first click) waits for it and then
     * makes its own, avoiding what that one made. Joining it instead answered the click with the
     * running generation's prompts, so the user saw the automatic ones in place of new ones.
     */
    private more;
    /** Abort every generation; the book is unusable afterwards. */
    dispose(): void;
    private run;
    /** The session's entry if it belongs to `key`; refreshed as the most recently used. */
    private current;
    private remember;
}
