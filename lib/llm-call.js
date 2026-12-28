/**
 * One streaming model call: route resolution, cancellation, timeout, and reply
 * assembly. A call sends a whole conversation and returns the model's reply as an
 * assistant message the caller appends to that conversation (see refine-chat.ts), plus
 * the reply's text, its tool calls, and the token usage the adapter reported.
 *
 * The llm service is addressed STRUCTURALLY (type-only import + an inline message
 * object) rather than through a runtime import of `@deepseek-ai/dsh-llm`. A plugin
 * installed with its own copy of that package would otherwise resolve a different
 * version than the running host, and the two copies need not agree on the message
 * object. Type-only imports are erased at emit, so the built plugin carries no
 * runtime dependency on the harness at all.
 *
 * @module dsh-easy-prompt/llm-call
 */
import { waitForService } from './abortable.js';
import { ReplyAssembler } from './model-messages.js';
import { errorMessage, trimmedText } from './values.js';
export { assistantTextMessage, toolResultMessage, userMessage } from './model-messages.js';
/** Reason a route could not be resolved. */
export class NoRouteError extends Error {
    constructor() {
        super('dsh-easy-prompt: no provider/model route available (pick a model in the plugin settings or in this conversation)');
        this.name = 'NoRouteError';
    }
}
function routeOf(candidate) {
    const provider = trimmedText(candidate?.provider);
    const model = trimmedText(candidate?.model);
    return provider !== '' && model !== '' ? { provider, model } : null;
}
/**
 * Resolve the route for one call, in precedence order: the dedicated model (when the
 * user chose one), the conversation's own model, the harness default selection, then
 * the last route seen on the live `llm/stream` waterfall.
 *
 * @param sources - the candidate routes.
 * @returns the route to use.
 * @throws {NoRouteError} when nothing is available.
 */
export function resolveRoute(sources) {
    const dedicated = routeOf(sources.dedicated);
    if (dedicated !== null) {
        return { ...dedicated, reasoningEffort: trimmedText(sources.dedicated?.reasoningEffort) };
    }
    const conversation = routeOf(sources.conversation);
    if (conversation !== null) {
        const sessionEffort = trimmedText(sources.conversation?.reasoningEffort);
        return sessionEffort !== '' ? { ...conversation, sessionEffort } : conversation;
    }
    const picked = routeOf(sources.defaults) ?? sources.lastSeen ?? null;
    if (picked !== null)
        return picked;
    throw new NoRouteError();
}
/** Choose an explicit, advertised effort. Undefined leaves the choice to the host. */
function selectEffort(requested, session, info) {
    const supports = (value) => value !== undefined
        && info.reasoning?.efforts.some((effort) => effort.id === value) === true;
    if (requested !== 'follow' && supports(requested))
        return { requested, effective: requested };
    const fallback = requested !== 'follow' ? 'unsupported-override' : session !== undefined && !supports(session) ? 'unsupported-session' : undefined;
    return { requested, ...(supports(session) ? { effective: session } : {}), ...(fallback !== undefined ? { fallback } : {}) };
}
/** Resolve and stream under one registration when the host offers prepared calls. */
async function conversationStream(llm, options, requested, sessionEffort) {
    const { provider, model, maxTokens, temperature, signal } = options;
    let choice;
    if (llm.prepareCall !== undefined) {
        const prepared = await llm.prepareCall({ provider, model, maxTokens, temperature }, signal, (controls, info) => {
            choice = selectEffort(requested, sessionEffort, info);
            return choice.effective === undefined ? controls : { ...controls, reasoningEffort: choice.effective };
        });
        signal?.throwIfAborted();
        // Older prepareCall implementations can ignore configure. Use their model-info API instead.
        if (choice !== undefined) {
            const actual = prepared.config.reasoningEffort;
            return {
                stream: prepared.stream({ ...options, ...prepared.config }),
                reasoning: { ...choice, ...(actual !== undefined ? { effective: actual } : {}) },
            };
        }
    }
    const info = await llm.resolveModelInfo?.(provider, model, signal);
    signal?.throwIfAborted();
    choice = info !== undefined ? selectEffort(requested, sessionEffort, info)
        : { requested, ...(requested !== 'follow' || sessionEffort !== undefined ? { fallback: 'capabilities-unavailable' } : {}) };
    if (choice.effective !== undefined)
        options.reasoningEffort = choice.effective;
    const actual = choice.effective ?? info?.reasoning?.defaultEffort;
    return { stream: llm.stream(options), reasoning: { ...choice, ...(actual !== undefined ? { effective: actual } : {}) } };
}
/**
 * Run one model call and assemble its reply.
 *
 * Cancellation and timeout both signal the underlying stream and stop waiting
 * for the adapter. An interrupted call yields no text at all.
 *
 * @param llm - the llm service.
 * @param request - route, conversation, config, and caller signal.
 * @returns the assembled reply or a typed failure, each with the call's token usage.
 */
export async function callModel(llm, request) {
    const controller = new AbortController();
    let timedOut = false;
    const onAbort = () => { controller.abort(); };
    request.signal.addEventListener('abort', onAbort, { once: true });
    const timer = request.config.timeoutMs > 0
        ? setTimeout(() => {
            if (controller.signal.aborted)
                return;
            timedOut = true;
            controller.abort();
        }, request.config.timeoutMs)
        : null;
    // Adapters emit usage before the terminal finish, so a call that fails after it still reports it.
    let usage;
    const fail = (failure) => ({ ok: false, failure, usage });
    // If the deadline fired first, a later caller cancel does not change its outcome.
    const interrupted = () => {
        if (timedOut)
            return fail({ code: 'TIMEOUT' });
        if (request.signal.aborted)
            return fail({ code: 'ABORTED' });
        return null;
    };
    let finishReason;
    let replayState;
    let reasoning;
    const reply = new ReplyAssembler();
    const upstream = (message) => fail({
        code: 'UPSTREAM', message,
        // A provider may reject the tools before generating anything. Do not retry as if it
        // refused them when it had already started writing the answer or a tool call.
        allowToolFallback: reply.text().trim() === '' && reply.toolCalls().length === 0,
    });
    const offersTools = request.tools !== undefined && request.tools.length > 0;
    try {
        const options = {
            provider: request.route.provider,
            model: request.route.model,
            system: request.system,
            messages: request.messages,
            temperature: request.config.temperature,
            maxTokens: request.config.maxTokens,
            signal: controller.signal,
        };
        if (offersTools)
            options.tools = request.tools;
        const stopped = interrupted();
        if (stopped !== null)
            return stopped;
        let stream;
        if (request.conversationEffort !== undefined) {
            const effort = request.conversationEffort;
            const prepared = await waitForService(controller.signal, () => conversationStream(llm, options, effort, request.route.sessionEffort));
            stream = prepared.stream;
            reasoning = prepared.reasoning;
        }
        else {
            const effort = request.route.reasoningEffort ?? request.config.reasoningEffort;
            if (effort !== '') {
                const info = request.checkRouteEffort === true
                    ? await waitForService(controller.signal, async () => llm.resolveModelInfo?.(options.provider, options.model, controller.signal))
                    : undefined;
                controller.signal.throwIfAborted();
                if (info === undefined || info.reasoning?.efforts.some((choice) => choice.id === effort) === true) {
                    options.reasoningEffort = effort;
                }
            }
            stream = llm.stream(options);
        }
        const iterator = stream[Symbol.asyncIterator]();
        try {
            for (;;) {
                const step = await waitForService(controller.signal, () => iterator.next());
                controller.signal.throwIfAborted();
                if (step.done === true)
                    break;
                const chunk = step.value;
                if (chunk.type === 'usage')
                    usage = chunk.usage;
                else if (chunk.type === 'finish') {
                    const finish = chunk;
                    finishReason = finish.reason;
                    replayState = finish.replayState;
                    break;
                }
                else
                    reply.push(chunk);
            }
        }
        finally {
            // Start cleanup even on cancellation and observe a late rejection, but
            // never keep the caller waiting past cancellation or the deadline.
            if (typeof iterator.return === 'function') {
                try {
                    const closing = Promise.resolve(iterator.return(undefined)).catch(() => undefined);
                    await waitForService(controller.signal, () => closing);
                }
                catch { /* Interrupted or already settling. */ }
            }
        }
    }
    catch (error) {
        return interrupted() ?? upstream(errorMessage(error));
    }
    finally {
        if (timer !== null)
            clearTimeout(timer);
        request.signal.removeEventListener('abort', onAbort);
    }
    const stopped = interrupted();
    if (stopped !== null)
        return stopped;
    if (finishReason?.kind === 'aborted')
        return fail({ code: 'ABORTED' });
    if (finishReason?.kind === 'error') {
        const message = finishReason.failure?.message;
        return upstream(typeof message === 'string' ? message : 'model call failed');
    }
    // Stream exhaustion (including EOF without a reason), a token cap, and unknown finish
    // reasons do not confirm that the visible text or tool arguments are complete.
    if (finishReason?.kind !== 'stop' && finishReason?.kind !== 'tool-calls')
        return fail({ code: 'INCOMPLETE_OUTPUT' });
    const calls = reply.toolCalls();
    if (finishReason.kind === 'tool-calls' && calls.length === 0)
        return fail({ code: 'INCOMPLETE_OUTPUT' });
    const text = reply.text();
    const blank = text.trim() === '';
    const success = (toolCalls) => ({
        ok: true, text, toolCalls, reply: reply.message(request.route, replayState), usage,
        ...(reasoning !== undefined ? { reasoning } : {}),
    });
    if (calls.length > 0)
        return offersTools ? success(calls) : fail({ code: 'TOOL_CALL' });
    if (blank)
        return fail({ code: 'EMPTY' });
    return success([]);
}
//# sourceMappingURL=llm-call.js.map