/** The refinement-local question tool and its independent budget. No Agent tools are registered. */
import { waitForService } from './abortable.js';
import { argsOf } from './lookups.js';
import { answeredQuestions, questionId } from './questions.js';
import { asRecord, trimmedText } from './values.js';
const PER_REPLY = 2;
const MAX_OPTIONS = 6;
export const QUESTION_TOOL = {
    name: 'ask_user_question',
    description: 'Ask the user for a decision or information only they can provide. Group independent questions in one call. Do not call again when the result says to finish.',
    parameters: {
        type: 'object', additionalProperties: false, required: ['questions'],
        properties: {
            questions: {
                type: 'array', minItems: 1, maxItems: PER_REPLY,
                items: {
                    type: 'object', additionalProperties: false, required: ['question'],
                    properties: {
                        question: { type: 'string', maxLength: 1000 },
                        options: { type: 'array', maxItems: MAX_OPTIONS, items: { type: 'string', maxLength: 200 },
                            description: 'Optional fixed choices. Omit when the user should answer in their own words.' },
                    },
                },
            },
        },
    },
};
/** Closing the card cancels the refinement; it is not a skipped answer batch. */
export class NativeQuestionCancelled extends Error {
}
const questionKey = (text) => text.trim().replace(/\s+/gu, ' ').toLowerCase();
/** Parses one model batch, calls the answerer, and reports only answers the user submitted. */
export class NativeQuestions {
    max;
    ask;
    remember;
    stopped = false;
    seen = new Set();
    confirmed = [];
    asked = 0;
    constructor(max, ask, remember, recalled = []) {
        this.max = max;
        this.ask = ask;
        this.remember = remember;
        for (const { question } of recalled)
            this.seen.add(questionKey(question));
    }
    left() { return this.stopped ? 0 : this.max - this.asked; }
    refusal(status) {
        return JSON.stringify({ status, answers: [], remainingQuestions: this.left() });
    }
    async run(call, signal) {
        const reject = (status) => ({ output: this.refusal(status), displayed: false });
        const left = this.left();
        if (left <= 0)
            return reject('finish_without_asking');
        const raw = argsOf(call.arguments).questions;
        if (!Array.isArray(raw) || raw.length < 1 || raw.length > Math.min(PER_REPLY, left))
            return reject('invalid_question_batch');
        const questions = [];
        const keys = new Set();
        for (const item of raw) {
            const { question: rawText, options } = asRecord(item);
            const question = trimmedText(rawText);
            const key = questionKey(question);
            if (question === '' || question.length > 1000 || this.seen.has(key) || keys.has(key))
                return reject('invalid_or_repeated_question');
            keys.add(key);
            if (options !== undefined && (!Array.isArray(options) || options.length > MAX_OPTIONS
                || options.some((option) => trimmedText(option) === '' || trimmedText(option).length > 200))) {
                return reject('invalid_question_options');
            }
            const picks = Array.isArray(options) ? [...new Set(options.map(trimmedText))].map((label) => ({ label })) : [];
            questions.push({ id: questionId(questions.length), question, ...(picks.length > 0 ? { options: picks } : {}) });
        }
        signal.throwIfAborted();
        let reply;
        try {
            reply = await waitForService(signal, () => this.ask(questions, signal));
        }
        catch (error) {
            if (signal.aborted || error instanceof NativeQuestionCancelled)
                throw error;
            this.stopped = true;
            return reject('unavailable_finish_without_asking');
        }
        signal.throwIfAborted();
        this.asked += questions.length;
        for (const key of keys)
            this.seen.add(key);
        const answers = questions.map(({ id, question, options }) => {
            const item = reply.answers?.find((answer) => answer.id === id);
            const selected = Array.isArray(item?.selected)
                ? [...new Set(item.selected.filter((label) => typeof label === 'string' && options?.some((option) => option.label === label) === true))]
                : [];
            const custom = trimmedText(item?.custom);
            return { id, question, selected, ...(custom !== '' ? { custom } : {}) };
        });
        const confirmed = answeredQuestions(questions.map(({ question }) => question), { answers });
        this.confirmed.push(...confirmed);
        this.remember(this.asked, confirmed);
        const skipped = confirmed.length < questions.length;
        if (skipped)
            this.stopped = true;
        return { displayed: true, output: JSON.stringify({
                status: skipped ? 'skipped_finish_without_asking' : this.left() > 0 ? 'answered' : 'answered_finish_without_asking',
                answers, remainingQuestions: this.left(),
            }) };
    }
}
//# sourceMappingURL=native-questions.js.map