/** The shared fidelity and length policy applied to the final rewrite candidate. */
import type { Anchor } from './anchors.js';
import type { ResolvedConfig } from './config.js';
type GateConfig = Pick<ResolvedConfig, 'fidelityGate' | 'lengthGate'>;
type QualityOutcome = {
    ok: false;
    actualChars: number;
    charBudget: number;
    ratio: number;
} | {
    ok: true;
    text: string;
    ratio: number;
    anchors: {
        total: number;
        kept: number;
        reinjected: number;
    };
    note: string;
};
/**
 * Build at most one combined repair instruction. Finish with its usable reply, if any,
 * or with the original candidate. Re-appending a missing fact takes precedence over
 * enforcing the length ceiling.
 */
export declare function assessRewrite(text: string, anchors: readonly Anchor[], lengthBase: string, maxRatio: number, config: GateConfig): {
    repairTurn: string | undefined;
    finish(repaired?: string): QualityOutcome;
};
export {};
