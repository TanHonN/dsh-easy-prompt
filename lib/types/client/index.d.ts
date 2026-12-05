//#region src/client/locales.d.ts
/**
 * Client-side copy (zh / en) registered through the harness locale service.
 * Host errors carry stable codes; the codes are translated here so the message
 * matches the interface language rather than the host's.
 *
 * @module dsh-smarter-prompt/client/locales
 */
/** Localized copy lookup bound to the plugin namespace. */
type TFn = (key: string) => string;
//#endregion
//#region src/client/index.d.ts
/** Required client services. */
declare const inject: string[];
interface LocaleFace {
  register(namespace: string, dicts: {
    zh: Record<string, string>;
    en: Record<string, string>;
  }): () => void;
  bind(namespace: string): TFn;
}
interface SlotsFace {
  inject(seat: string, fn: () => unknown): unknown;
  register(options: {
    name: string;
    id?: string;
    priority?: number;
    order?: number;
    locale?: string;
    /** Keyed slots (`plugins.bundle.config`) address the entry by key. */
    key?: string;
    inject?: (sessionId: string) => unknown;
    /** Chain slots (`conversation.composer`): the entry renders when this returns non-null. */
    select?: (ownerProps: {
      pendingInteraction?: unknown;
    }) => unknown;
  }, component: unknown): unknown;
}
interface ClientContext {
  slots: SlotsFace;
  locale?: LocaleFace;
  effect(fn: () => unknown | (() => void), label?: string): void;
  get?(name: string): unknown;
  /** Cordis: run `apply` once every named service is provided, and undo it when one goes. */
  inject?(services: readonly string[], apply: (inner: ClientContext & Record<string, unknown>) => unknown): unknown;
}
/**
 * Attach the client half.
 *
 * @param ctx - client context carrying `slots` and `locale`.
 */
declare function apply(ctx: ClientContext): void;
//#endregion
export { apply, inject };