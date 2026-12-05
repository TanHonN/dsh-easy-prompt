/** The shared fidelity and length policy applied to the final rewrite candidate. */

import type { Anchor } from './anchors.js'
import type { ResolvedConfig } from './config.js'
import { checkFidelity, fidelityNote, reinjectionBlock, repairClause } from './fidelity.js'
import { charLength, lengthRepairClause, lengthVerdict } from './length-gate.js'

type GateConfig = Pick<ResolvedConfig, 'fidelityGate' | 'lengthGate'>

type QualityOutcome =
  | { ok: false; actualChars: number; charBudget: number; ratio: number }
  | { ok: true; text: string; ratio: number; anchors: { total: number; kept: number; reinjected: number }; note: string }

/**
 * Build at most one combined repair instruction. Finish with its usable reply, if any,
 * or with the original candidate. Re-appending a missing fact takes precedence over
 * enforcing the length ceiling.
 */
export function assessRewrite(
  text: string, anchors: readonly Anchor[], lengthBase: string, maxRatio: number, config: GateConfig,
): { repairTurn: string | undefined; finish(repaired?: string): QualityOutcome } {
  const initialFidelity = checkFidelity(anchors, text)
  const verdict = config.lengthGate ? lengthVerdict(lengthBase, text, maxRatio) : { kind: 'ok' as const }
  const clauses: string[] = []
  if (verdict.kind === 'converge') clauses.push(lengthRepairClause(charLength(text), verdict.charBudget))
  if (initialFidelity.missing.length > 0) clauses.push(repairClause(initialFidelity.missing))

  return {
    repairTurn: clauses.length > 0 ? clauses.join('\n').trim() : undefined,
    finish(repaired) {
      const fidelity = repaired === undefined ? initialFidelity : checkFidelity(anchors, repaired)
      const candidate = repaired ?? text
      const block = config.fidelityGate ? reinjectionBlock(fidelity.missing) : ''
      const result = candidate + block
      const reinjected = block !== '' ? fidelity.missing.length : 0
      const final = lengthVerdict(lengthBase, result, maxRatio)
      if (config.lengthGate && reinjected === 0 && final.kind === 'converge') {
        return { ok: false, actualChars: charLength(result), charBudget: final.charBudget, ratio: final.ratio }
      }
      return {
        ok: true, text: result, ratio: final.ratio,
        anchors: { total: fidelity.total, kept: fidelity.kept, reinjected },
        note: reinjected > 0 ? fidelityNote(fidelity.missing) : '',
      }
    },
  }
}
