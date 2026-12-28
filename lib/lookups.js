/**
 * Lookups the refinement model may run over the conversation's earlier messages (session-lookup.ts).
 *
 * A round is one model response that calls tools; every call in it runs and its output
 * goes back to the model as a tool result in the refinement's conversation (refine-chat.ts).
 *
 * @module dsh-easy-prompt/lookups
 */
import { createHash } from 'node:crypto';
/** Limits shared by every lookup source. */
const LIMIT = Object.freeze({
    /** Most calls one round runs; further calls in the same response are refused. */
    callsPerRound: 4,
    /**
      * Characters of lookup output one refinement keeps in total, so lookups cannot crowd out
      * the draft.
     */
    totalChars: 30000,
});
/** Tool-result copy for calls that are not run or not kept whole. */
const REFUSAL = Object.freeze({
    tooMany: 'Not run: at most ' + String(LIMIT.callsPerRound) + ' lookups per round.',
    noRounds: 'Not run: no lookup rounds are left for this step. Answer now without calling tools.',
    notHere: (name) => 'Not run: ' + name + ' is not available in this step.',
    unknown: (names) => 'Unknown tool. Available: ' + names.join(', ') + '.',
    truncated: '\n… (lookup results truncated)',
    exhausted: 'Not kept: the lookup output limit of this refinement is reached. Answer with what you have.',
});
const outputDigest = (text) => createHash('sha256').update(text, 'utf16le').digest('hex');
const visibleOutput = (text, room) => text.length <= room ? text : text.slice(0, room) + REFUSAL.truncated;
/** Recover the exact previously visible output only when it still matches. */
export function verifiedLookupOutput(evidence, text) {
    const output = visibleOutput(text, evidence.room);
    return evidence.digest === outputDigest(output) ? output : undefined;
}
/** Lookup rounds one budget may still use. */
export class RoundBudget {
    max;
    used = 0;
    constructor(max) {
        this.max = max;
    }
    /** Rounds left. */
    left() {
        return Math.max(0, this.max - this.used);
    }
    /** Rounds taken so far. */
    spent() {
        return this.used;
    }
    /** Take one round. */
    spend() {
        this.used += 1;
    }
}
/** Every lookup source of one refinement, behind one tool list. */
export class Lookups {
    sources;
    /** Lookup output kept so far, in characters. */
    size;
    constructor(sources, replayed = []) {
        this.sources = sources;
        this.size = replayed.reduce((size, output) => size + output.length, 0);
    }
    /** The tools of every source, in source order. */
    tools() {
        return this.sources.flatMap((source) => source.tools);
    }
    /** Names of the tools offered by the given sources. */
    static namesOf(sources) {
        return new Set(sources.flatMap((source) => source.tools.map((tool) => tool.name)));
    }
    /**
     * Run one round: every call the model made in one response, in order. A call to a tool
     * the step does not allow, or beyond the per-round limit, is answered without running.
     *
     * @param calls - the model's tool calls.
     * @param allowed - names of the tools this step may run.
     * @param signal - cancels the lookups in flight.
     * @returns one result per call, in call order.
     */
    async runRound(calls, allowed, signal) {
        const outputs = await Promise.all(calls.map((call, position) => position < LIMIT.callsPerRound
            ? this.runOne(call, allowed, signal) : { output: REFUSAL.tooMany, ran: false }));
        // Kept in call order, so the limit cuts the same calls however the lookups finished.
        return calls.map((call, position) => {
            const room = LIMIT.totalChars - this.size;
            if (room <= 0)
                return { callId: call.id, output: REFUSAL.exhausted };
            const result = outputs[position];
            const output = visibleOutput(result?.output ?? '', room);
            this.size += output.length;
            const evidence = result?.ran ? { name: call.name, arguments: call.arguments, room, digest: outputDigest(output) } : undefined;
            return { callId: call.id, output, ...(evidence !== undefined ? { evidence } : {}) };
        });
    }
    /**
     * Answer every call of a response that came after the step's rounds ran out.
     *
     * @param calls - the model's tool calls.
     * @returns one refusal per call.
     */
    static refuseAll(calls) {
        return calls.map((call) => ({ callId: call.id, output: REFUSAL.noRounds }));
    }
    async runOne(call, allowed, signal) {
        const source = this.sources.find((candidate) => candidate.tools.some((tool) => tool.name === call.name));
        if (source === undefined)
            return { output: REFUSAL.unknown([...allowed]), ran: false };
        if (!allowed.has(call.name))
            return { output: REFUSAL.notHere(call.name), ran: false };
        return { output: await source.run(call, signal), ran: true };
    }
}
/** Parse a tool-call argument object; anything else reads as no arguments. */
export function argsOf(raw) {
    try {
        const value = JSON.parse(raw === '' ? '{}' : raw);
        return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
    }
    catch {
        return {};
    }
}
//# sourceMappingURL=lookups.js.map