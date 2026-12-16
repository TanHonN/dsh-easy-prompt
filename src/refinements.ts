/** Active rewrites, keyed by the caller's composer scope rather than by session alone. */
import { ERR, refuse, type ImproveOutcome } from './orchestrate.js'

export class Refinements {
  private readonly active = new Map<string | symbol, AbortController>()

  /** A newer request in the same scope replaces this run; sessionless requests never replace one another. */
  async start(scope: string | undefined, signal: AbortSignal, refine: (signal: AbortSignal) => Promise<ImproveOutcome>): Promise<ImproveOutcome> {
    if (signal.aborted) return refuse(ERR.ABORTED, '已取消')
    const key = scope ?? Symbol()
    const previous = this.active.get(key)
    const controller = new AbortController()
    this.active.set(key, controller)
    previous?.abort()
    try {
      return await refine(AbortSignal.any([signal, controller.signal]))
    } finally {
      if (this.active.get(key) === controller) this.active.delete(key)
    }
  }

  /** End every active rewrite on plugin teardown. */
  dispose(): void {
    for (const controller of this.active.values()) controller.abort()
    this.active.clear()
  }
}
