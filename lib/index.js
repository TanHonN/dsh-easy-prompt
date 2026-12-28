/** DSH Host entry: wire services and per-instance state to the plugin's operations. */
import { readLiveSettings, resolveConfig } from './config.js';
import { improveDraft, modelFor } from './orchestrate.js';
import { AnswerMemory } from './answer-memory.js';
import { readAttachments } from './attachments.js';
import { Refinements } from './refinements.js';
import { NativeQuestionCancelled } from './native-questions.js';
import { liveMessages } from './history.js';
import { hostSessions } from './host-sessions.js';
import { InspirationBook } from './inspiration.js';
import { isOneOf, MODE_VALUES } from './settings-fields.js';
import { asRecord, errorMessage } from './values.js';
import { createHttpRoute } from './http-route.js';
import { NATIVE_QUESTION_ID_PREFIX, PLUGIN_ID } from './api-routes.js';
/** Cordis plugin name. */
export const name = PLUGIN_ID;
/** Required services: the model registry and the HTTP carrier. */
export const inject = ['llm', 'webServer'];
export { Config } from './config.js';
/** Prefix of every host log line. */
const LOG_PREFIX = '[dsh-easy-prompt] ';
/**
 * Attach the plugin.
 *
 * @param ctx - cordis context carrying `llm` and `webServer`.
 * @param rawConfig - loader-supplied configuration (all keys optional).
 */
export function apply(ctx, rawConfig) {
    const config = resolveConfig(rawConfig);
    const log = ctx.logger;
    // ctx.get() is the non-throwing accessor for a service outside the declared inject
    // list; reading ctx.<service> directly throws for an uninjected one.
    const service = (serviceName) => ctx.get(serviceName);
    const { sessions, conversationModel, sessionMessages } = hostSessions(service);
    // Last route observed on the live waterfall: the fallback when neither the config
    // nor the default-model selection names one. Waterfall listeners MUST delegate.
    let lastRoute = null;
    ctx.on('llm/stream', ((options, next) => {
        if (typeof options.provider === 'string' && typeof options.model === 'string'
            && options.provider !== '' && options.model !== '') {
            lastRoute = { provider: options.provider, model: options.model };
        }
        return next();
    }));
    // One per plugin instance: answers outlive a failed request so its retry does not ask again.
    const answers = new AnswerMemory();
    const refinements = new Refinements();
    ctx.effect(() => () => { refinements.dispose(); }, 'dsh-easy-prompt: refinements');
    // DSH broadcasts native cards by Agent, not by originating client. Keep at most one
    // Easy Prompt card open per session without serializing or cancelling its refinements.
    const nativeCards = new Set();
    // The draft's attachments. Images go through the host's prompt admission, the same
    // validation and content-addressed storage a sent prompt uses (sending the draft later
    // stores the same bytes under the same id). File receipts belong to the session's agent.
    const attachmentServices = () => {
        const store = service('attachments');
        const uploads = service('fileUploads');
        const agents = service('agents');
        if (typeof store?.admitPromptContent !== 'function' || typeof store.readFileStream !== 'function')
            return undefined;
        return {
            admit: (parts) => store.admitPromptContent(parts),
            resolveFile: (sessionId, receiptId) => {
                const agent = typeof agents?.get === 'function' ? agents.get(sessionId) : undefined;
                return agent !== undefined && typeof uploads?.resolve === 'function' ? uploads.resolve(agent, receiptId) : undefined;
            },
            readFile: (ref, signal) => store.readFileStream(ref, signal),
        };
    };
    // Inspiration prompts per session; one generation per point of a conversation.
    const inspirationBook = new InspirationBook();
    ctx.effect(() => () => { inspirationBook.dispose(); }, 'dsh-easy-prompt: inspiration prompts');
    /**
     * Inspiration prompts for one session. `more` asks for new ones; otherwise the ones made for
     * the conversation's current point come back, generated once when there are none.
     */
    async function inspiration(sessionId, more, signal) {
        const settings = readLiveSettings(rawConfig);
        const target = modelFor(deps(settings), sessionId);
        if (!target.ok)
            return target;
        let messages = [];
        // Same source as the refinement's context: a broken session store reads as no conversation.
        try {
            messages = liveMessages(sessions(), sessionId);
        }
        catch {
            messages = [];
        }
        return inspirationBook.request(sessionId, { llm: target.llm, route: target.route, config, messages }, more, signal);
    }
    // Auto-inspiration (settings page): generate after every completed agent reply, whether or not the
    // user is looking, so the prompts are ready when the session is next shown. Subagent
    // sessions are skipped: nobody types into their composer.
    ctx.on('session/event', ((session, event) => {
        if (event?.type !== TURN_END || event.data?.reason?.kind !== TURN_COMPLETED)
            return;
        if (typeof session?.id !== 'string' || session.header?.origin === SUBAGENT_ORIGIN)
            return;
        if (!readLiveSettings(rawConfig).autoInspiration)
            return;
        const sessionId = session.id;
        void inspiration(sessionId, false, new AbortController().signal).then((outcome) => {
            if (!outcome.ok && config.logFailures)
                log?.warn?.(LOG_PREFIX + 'auto-inspiration ' + outcome.code + ': ' + outcome.message);
        }, (error) => {
            if (config.logFailures)
                log?.warn?.(LOG_PREFIX + 'auto-inspiration: ' + errorMessage(error));
        });
    }));
    // Host faces for one request, with the settings that request runs under.
    const deps = (settings) => {
        const defaults = service('agentDefaultModel');
        const attachments = attachmentServices();
        return {
            dedicated: settings.modelSource === 'dedicated'
                ? { provider: settings.provider, model: settings.model, reasoningEffort: settings.reasoningEffort }
                : undefined,
            conversationModel,
            llm: service('llm'),
            selection: typeof defaults?.currentSelection === 'function'
                ? defaults.currentSelection()
                : undefined,
            lastRoute,
            sessions: sessions(),
            answers,
            readAttachments: attachments !== undefined
                ? (sessionId, wire, signal) => readAttachments(attachments, sessionId, wire, signal)
                : undefined,
            sessionMessages,
        };
    };
    ctx.effect(() => ctx.webServer.register(createHttpRoute({
        publicConfig: () => {
            const settings = readLiveSettings(rawConfig);
            return {
                ok: true, defaultMode: settings.mode, modes: MODE_VALUES,
                maxRatio: Object.fromEntries(MODE_VALUES.map((mode) => [mode, config.standardMaxRatio])),
                smartContext: config.smartContext,
            };
        },
        maxImageBytes: () => service('attachments')?.imageLimits?.maxMessageImageBytes,
        startRefine, inspiration,
        warn: (message) => { if (config.logFailures)
            log?.warn?.(LOG_PREFIX + message); },
    })), 'dsh-easy-prompt: improve api');
    /** Bind the native card to the exact live Agent; never start an Agent or turn to ask. */
    function nativeAnswerer(sessionId, draft, willSend) {
        const questions = service('userQuestions');
        const agents = service('agents');
        const agent = agents?.get?.(sessionId);
        if (agent == null || typeof questions?.ask !== 'function')
            return undefined;
        const detail = willSend ? /\p{Script=Han}/u.test(draft)
            ? '继续补全后，如草稿未更改，将发送到当前会话。'
            : 'After refinement, the prompt will be sent to this conversation if the draft is unchanged.' : undefined;
        return async (items, signal) => {
            signal.throwIfAborted();
            if (nativeCards.has(sessionId))
                throw new Error('Another Easy Prompt native card is already open');
            nativeCards.add(sessionId);
            try {
                const reply = await questions.ask({ agent, signal, questions: items.map((item) => ({
                        ...item, id: NATIVE_QUESTION_ID_PREFIX + item.id, ...(detail !== undefined ? { detail } : {}),
                    })) });
                return { answers: reply.answers?.flatMap((item) => typeof item.id === 'string' && item.id.startsWith(NATIVE_QUESTION_ID_PREFIX)
                        ? [{ ...item, id: item.id.slice(NATIVE_QUESTION_ID_PREFIX.length) }] : []) ?? [] };
            }
            catch (error) {
                const { code } = asRecord(error);
                if (code === 'ASK_CANCELLED' || code === 'ASK_ABORTED')
                    throw new NativeQuestionCancelled('Native question was cancelled');
                throw error;
            }
            finally {
                nativeCards.delete(sessionId);
            }
        };
    }
    /** The rewrite, including any native questions, is one HTTP request. */
    function startRefine(input, signal, nativeInteractionAllowed, clientId) {
        // One settings snapshot per refinement: a save landing mid-refinement cannot mix values.
        const settings = readLiveSettings(rawConfig);
        const draft = typeof input.text === 'string' ? input.text : '';
        const sessionId = typeof input.sessionId === 'string' && input.sessionId !== '' ? input.sessionId : '';
        // Requests without a client ID share a lane, but a caller without answering permission cannot evict an owner's run.
        const scope = sessionId === '' ? undefined : JSON.stringify([sessionId, clientId ?? null, nativeInteractionAllowed]);
        const attachments = Array.isArray(input.attachments) ? input.attachments : [];
        // The settings page owns the mode; a request may still name one explicitly.
        const mode = isOneOf(input.mode, MODE_VALUES) ? input.mode : settings.mode;
        const feedback = typeof input.feedback === 'string' ? input.feedback.trim() : '';
        const modelInput = {
            draft, sessionId, mode, attachments, feedback,
            answerScope: scope,
            conversationReasoningEffort: settings.conversationReasoningEffort,
            maxQuestions: settings.maxQuestions,
            lookupRounds: settings.sessionLookupRounds,
        };
        const askNative = nativeInteractionAllowed && input.nativeQuestions === true
            && sessionId !== '' && settings.maxQuestions > 0 ? nativeAnswerer(sessionId, draft, feedback === '' && input.sendAfterRefine === true) : undefined;
        return refinements.start(scope, signal, (runSignal) => improveDraft({ ...deps(settings), askNative }, config, { ...modelInput, signal: runSignal }));
    }
}
/** The session event that ends an agent turn, the reason of one that finished normally, and a subagent session's origin. */
const TURN_END = 'turn/end';
const TURN_COMPLETED = 'completed';
const SUBAGENT_ORIGIN = 'subagent';
//# sourceMappingURL=index.js.map