/**
 * The enhancement orchestrator: generate, ask, gate, repair once, report.
 *
 * Kept free of cordis so the whole reply pipeline can be driven by a stub model in
 * tests — the gates are the product, so they are verified deterministically rather
 * than by hoping a real model misbehaves.
 *
 * Every model call of one refinement goes through one {@link RefineChat}, so each call
 * repeats the previous one's request as its prefix (prompt-cache friendly) and lookups
 * found in one step stay visible to every later step.
 *
 * @module dsh-easy-prompt/orchestrate
 */
import type { Mode, ResolvedConfig } from './config.js';
import { type SessionsFace } from './history.js';
import { type CallFailure, type LlmFace, type ReasoningReport, type Route, type RouteSources } from './llm-call.js';
import { type NativeAsk } from './native-questions.js';
import { type UsageReport } from './refine-chat.js';
import { type ConversationEffort } from './settings-fields.js';
import type { AnswerMemory } from './answer-memory.js';
/** Stable error codes the client maps to localized copy. */
export declare const ERR: {
    readonly EMPTY: "EMPTY";
    readonly COMMAND: "COMMAND";
    readonly TOO_LONG: "TOO_LONG";
    readonly BAD_BODY: "BAD_BODY";
    readonly NO_ROUTE: "NO_ROUTE";
    readonly TIMEOUT: "TIMEOUT";
    readonly ABORTED: "ABORTED";
    readonly EMPTY_OUTPUT: "EMPTY_OUTPUT";
    readonly INCOMPLETE_OUTPUT: "INCOMPLETE_OUTPUT";
    readonly TOOL_CALL: "TOOL_CALL";
    readonly LENGTH_EXCEEDED: "LENGTH_EXCEEDED";
    readonly UPSTREAM: "UPSTREAM";
    /** Inspiration prompts were asked for a session with no finished exchange to build on. */
    readonly NO_CONTEXT: "NO_CONTEXT";
    readonly UNKNOWN: "UNKNOWN";
};
/** Quality certificate returned on success. */
export interface ImproveMeta {
    mode: Mode;
    model: string;
    ratio: number;
    ratioLabel: string;
    elapsedMs: number;
    anchors: {
        total: number;
        kept: number;
        reinjected: number;
    };
    note: string;
    /** Why session context was used: the smart-context trigger, 'last-turn', 'lookup', or 'none'. */
    contextUsed: string;
    /** Follow-up questions asked about missing information, and how many the user answered. */
    questions: {
        asked: number;
        answered: number;
    };
    /** This run used a native card; the client must wait for the mounted composer before sending. */
    nativeQuestionShown?: true;
    /** Session lookup rounds the model used for the rewrite. */
    lookups: number;
    /** Tokens of every model call of the refinement; absent when no call reported any. */
    usage?: UsageReport;
    /** Effort for the model response that supplied the final rewrite. */
    reasoning?: ReasoningReport;
}
/** Success payload. */
export interface ImproveOk {
    ok: true;
    text: string;
    meta: ImproveMeta;
}
/** Failure payload — the draft is never touched. */
export interface ImproveErr {
    ok: false;
    code: string;
    message: string;
}
/** What the route returns. */
export type ImproveOutcome = ImproveOk | ImproveErr;
export type { SessionsFace };
/** Everything the orchestrator needs from the host. */
export interface ImproveDeps {
    readonly llm: LlmFace | undefined;
    /** `agentDefaultModel.currentSelection()` output, when the service exists. */
    readonly selection?: {
        provider?: unknown;
        model?: unknown;
    } | undefined;
    /** The settings-page dedicated model, present only when that source is selected. */
    readonly dedicated?: {
        provider?: unknown;
        model?: unknown;
        reasoningEffort?: unknown;
    } | undefined;
    /** Model picked in the request's conversation, when the host can say. */
    readonly conversationModel?: (sessionId: string) => RouteSources['conversation'];
    /** Route captured from the live `llm/stream` waterfall, when one has been seen. */
    readonly lastRoute?: Route | null;
    readonly sessions?: SessionsFace | undefined;
    /** Native card presenter, scoped by the Host to this request. */
    readonly askNative?: NativeAsk | undefined;
    /** Answers kept across a failed refinement, so retrying the same draft does not ask again. */
    readonly answers?: AnswerMemory | undefined;
    /**
     * Reads the draft's attachments into model content blocks; undefined on hosts without
     * attachment storage, where attachments are left out.
     */
    readonly readAttachments?: ((sessionId: string, wire: readonly unknown[], signal: AbortSignal) => Promise<readonly unknown[]>) | undefined;
    /** Loads a session's messages for lookups; undefined when the host cannot. */
    readonly sessionMessages?: ((sessionId: string, signal?: AbortSignal) => Promise<unknown>) | undefined;
}
/** One request. */
export interface ImproveInput {
    readonly draft: string;
    /** Explicit changes to make to the current version, separate from the draft itself. */
    readonly feedback?: string;
    readonly sessionId: string;
    /** Retry answers belong to this client and session; direct callers default to the session id. */
    readonly answerScope?: string | undefined;
    readonly mode: Mode;
    readonly signal: AbortSignal;
    readonly conversationReasoningEffort?: ConversationEffort;
    /** Most follow-up questions to ask; 0 asks none. */
    readonly maxQuestions?: number;
    /** The draft's attachments, as the composer serialized them. */
    readonly attachments?: readonly unknown[];
    /** Most lookup rounds the rewrite steps may use together; 0 (the default) runs none. */
    readonly lookupRounds?: number;
}
export declare function refuse(code: string, message: string): ImproveErr;
/** The refusal for a failed model call; shared with inspiration prompts. */
export declare function failureOf(failure: CallFailure, cfg: ResolvedConfig): ImproveErr;
/**
 * The model service and route a request of one session uses, or why there is none. Shared by
 * refinements and inspiration prompts, so both pick the same model the same way.
 *
 * @param deps - host faces (model service, route sources).
 * @param sessionId - the request's session, or '' for none.
 */
export declare function modelFor(deps: Pick<ImproveDeps, 'llm' | 'dedicated' | 'conversationModel' | 'selection' | 'lastRoute'>, sessionId: string): {
    ok: true;
    llm: LlmFace;
    route: Route;
} | ImproveErr;
/**
 * Run one enhancement end to end.
 *
 * One model conversation carries the original rewrite, follow-up answers, and at most one
 * quality repair. Rewrite lookups share a budget separate from native follow-up questions.
 *
 * @param deps - host faces (model, route sources, sessions).
 * @param cfg - resolved configuration.
 * @param input - the draft, session, mode, and caller signal.
 * @returns the success payload with its certificate, or a typed failure.
 */
export declare function improveDraft(deps: ImproveDeps, cfg: ResolvedConfig, input: ImproveInput): Promise<ImproveOutcome>;
