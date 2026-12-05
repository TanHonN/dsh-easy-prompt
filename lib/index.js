import { MODE_VALUES, maxRatioFor, readLiveSettings, resolveConfig } from './config.js';
import { improveDraft, modelFor } from './orchestrate.js';
import { AnswerMemory } from './answer-memory.js';
import { readAttachments } from './attachments.js';
import { FollowUpDesk } from './follow-up.js';
import { liveMessages } from './history.js';
import { NextStepBook } from './next-steps.js';
import { messagesOfLog } from './session-lookup.js';
import { isOneOf } from './settings-fields.js';
import { errorMessage } from './values.js';
import { fileKnowledgeStore, loadKnowledge } from './workspace-knowledge.js';
import { createHttpRoute } from './http-route.js';
import { PLUGIN_ID } from './api-routes.js';
/** Cordis plugin name. */
export const name = PLUGIN_ID;
/** Required services: the model registry and the HTTP carrier. */
export const inject = ['llm', 'webServer'];
export { Config } from './config.js';
/** Prefix of every host log line. */
const LOG_PREFIX = '[dsh-smarter-prompt] ';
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
    // The model picked in one conversation: the host's durable `modelSelection` session
    // projection (`next` = pending pick, else the last request's route). Read structurally
    // and defensively — on hosts without it the route falls back to the default model.
    const conversationModel = (sessionId) => {
        const sessions = service('sessions');
        const projections = service('sessionProjections');
        if (typeof sessions?.get !== 'function' || typeof projections?.stateOf !== 'function')
            return undefined;
        try {
            const session = sessions.get(sessionId);
            if (session === undefined)
                return undefined;
            const state = projections.stateOf(session, 'modelSelection');
            return state?.pending ?? state?.lastUsed ?? undefined;
        }
        catch {
            return undefined;
        }
    };
    // One per plugin instance: answers outlive a failed request so its retry does not ask again.
    const answers = new AnswerMemory();
    // Refinements whose follow-up questions are open in a composer panel.
    const desk = new FollowUpDesk();
    ctx.effect(() => () => { desk.dispose(); }, 'dsh-smarter-prompt: follow-up questions');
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
    // A session's messages for lookups. The query service reads the whole log, including
    // turns a compaction has since summarized; without it, the live session's current messages.
    const sessionMessages = async (sessionId) => {
        const query = service('sessionQuery');
        if (typeof query?.readSession === 'function') {
            try {
                return messagesOfLog((await query.readSession(sessionId)).events);
            }
            catch { /* fall back to the live session below */ }
        }
        return liveMessages(service('sessions'), sessionId);
    };
    // DSH's web search service (`@deepseek-ai/dsh-web`), the one its own `web_search` tool
    // uses, with whichever provider the user configured. Absent on hosts without it.
    const webSearch = () => {
        const web = service('web');
        return typeof web?.search === 'function' ? { search: (request, signal) => web.search(request, signal) } : undefined;
    };
    // The workspace knowledge file lives in the session's workspace: the directory the session
    // was created in (its header), not its current directory, which `cd` can move into a
    // subfolder or elsewhere. Sessions without one get no knowledge file.
    const knowledge = (sessionId) => {
        const sessions = service('sessions');
        try {
            const root = sessions?.get?.(sessionId)?.header?.cwd;
            return typeof root === 'string' && root !== '' ? fileKnowledgeStore(root) : undefined;
        }
        catch {
            return undefined;
        }
    };
    // Next-step suggestions per session; one generation per point of a conversation.
    const nextSteps = new NextStepBook();
    ctx.effect(() => () => { nextSteps.dispose(); }, 'dsh-smarter-prompt: next-step suggestions');
    /**
     * Next-step suggestions for one session. `more` asks for new ones; otherwise the ones made for
     * the conversation's current point come back, generated once when there are none.
     */
    async function suggest(sessionId, more, signal) {
        const settings = readLiveSettings(rawConfig);
        const target = modelFor(deps(settings), sessionId);
        if (!target.ok)
            return target;
        const store = config.knowledgeChars > 0 ? knowledge(sessionId) : undefined;
        const loaded = store !== undefined ? await loadKnowledge(store, config.knowledgeChars) : undefined;
        let messages = [];
        // Same source as the refinement's context: a broken session store reads as no conversation.
        try {
            messages = liveMessages(service('sessions'), sessionId);
        }
        catch {
            messages = [];
        }
        return nextSteps.request(sessionId, { llm: target.llm, route: target.route, config, messages, knowledge: loaded?.text ?? '' }, more, signal);
    }
    // Auto-suggest (settings page): generate after every completed agent reply, whether or not the
    // user is looking, so the suggestions are ready when the session is next shown. Subagent
    // sessions are skipped: nobody types into their composer.
    ctx.on('session/event', ((session, event) => {
        if (event?.type !== TURN_END || event.data?.reason?.kind !== TURN_COMPLETED)
            return;
        if (typeof session?.id !== 'string' || session.header?.origin === SUBAGENT_ORIGIN)
            return;
        if (!readLiveSettings(rawConfig).autoSuggest)
            return;
        const sessionId = session.id;
        void suggest(sessionId, false, new AbortController().signal).then((outcome) => {
            if (!outcome.ok && config.logFailures)
                log?.warn?.(LOG_PREFIX + 'auto-suggest ' + outcome.code + ': ' + outcome.message);
        }, (error) => {
            if (config.logFailures)
                log?.warn?.(LOG_PREFIX + 'auto-suggest: ' + errorMessage(error));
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
            sessions: service('sessions'),
            answers,
            web: webSearch(),
            readAttachments: attachments !== undefined
                ? (sessionId, wire, signal) => readAttachments(attachments, sessionId, wire, signal)
                : undefined,
            sessionMessages,
            knowledge,
        };
    };
    ctx.effect(() => ctx.webServer.register(createHttpRoute({
        publicConfig: () => ({
            ok: true, defaultMode: readLiveSettings(rawConfig).mode, modes: MODE_VALUES,
            maxRatio: Object.fromEntries(MODE_VALUES.map((mode) => [mode, maxRatioFor(config, mode)])),
            smartContext: config.smartContext,
        }),
        maxImageBytes: () => service('attachments')?.imageLimits?.maxMessageImageBytes,
        startRefine, desk, suggest,
        warn: (message) => { if (config.logFailures)
            log?.warn?.(LOG_PREFIX + message); },
    })), 'dsh-smarter-prompt: improve api');
    /**
     * Start one refinement from an `/improve` body. A request that says its client can show
     * the follow-up panel (and names a session) may get questions back instead of a result.
     */
    function startRefine(input, signal) {
        // One settings snapshot per refinement: a save landing mid-refinement cannot mix values.
        const settings = readLiveSettings(rawConfig);
        const draft = typeof input.text === 'string' ? input.text : '';
        const sessionId = typeof input.sessionId === 'string' && input.sessionId !== '' ? input.sessionId : '';
        const attachments = Array.isArray(input.attachments) ? input.attachments : [];
        // The settings page owns the mode; a request may still name one explicitly.
        const mode = isOneOf(input.mode, MODE_VALUES) ? input.mode : settings.mode;
        const interactive = input.interactive === true && sessionId !== '';
        return desk.start(sessionId, signal, (ask, runSignal) => improveDraft({ ...deps(settings), askUser: interactive ? () => ask : undefined }, config, {
            draft, sessionId, mode, signal: runSignal, attachments,
            conversationReasoningEffort: settings.conversationReasoningEffort,
            maxQuestions: settings.maxQuestions,
            lookupRounds: settings.sessionLookupRounds,
            stardeaIdeas: settings.stardeaIdeas,
            stardeaRounds: settings.stardeaRounds,
            stardeaWebSearch: settings.stardeaWebSearch,
        }));
    }
}
/** The session event that ends an agent turn, the reason of one that finished normally, and a subagent session's origin. */
const TURN_END = 'turn/end';
const TURN_COMPLETED = 'completed';
const SUBAGENT_ORIGIN = 'subagent';
//# sourceMappingURL=index.js.map