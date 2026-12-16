/**
 * The settings-page fields' closed value sets, defaults and bounds.
 *
 * Pure data with no host imports, so both halves read the same values: the host Config
 * schema and resolver (config.ts) and the browser settings section (client/settings.ts),
 * which validates before Save and must agree with what the schema accepts.
 *
 * @module dsh-easy-prompt/settings-fields
 */
/** Settings-page mode choices, in display order. */
export declare const MODE_VALUES: readonly ["standard", "plan", "argument"];
/** Settings-page model-source choices, in display order. */
export declare const MODEL_SOURCE_VALUES: readonly ["conversation", "dedicated"];
export declare const CONVERSATION_EFFORT_VALUES: readonly ["follow", "low", "medium", "high", "xhigh", "max"];
export type ConversationEffort = typeof CONVERSATION_EFFORT_VALUES[number];
export declare const DEFAULT_CONVERSATION_EFFORT: ConversationEffort;
/** Enhancement mode. */
export type Mode = typeof MODE_VALUES[number];
/** Which model refines the prompt. */
export type ModelSource = typeof MODEL_SOURCE_VALUES[number];
/** Mode used when none is saved. */
export declare const DEFAULT_MODE: Mode;
/** The existing profile field for these modes. */
export declare const MODE_FIELD = "newMode";
export declare function savedMode(value: unknown): Mode;
/** Model source used when none is saved. */
export declare const DEFAULT_MODEL_SOURCE: ModelSource;
/** Fewest follow-up questions the cap may be set to. */
export declare const MIN_MAX_QUESTIONS = 1;
/** Default cap on follow-up questions per refinement (user-chosen). */
export declare const DEFAULT_MAX_QUESTIONS = 5;
/** Fewest lookup rounds; 0 turns session lookups off. */
export declare const MIN_LOOKUP_ROUNDS = 0;
/** Default session lookup rounds per refinement (user-chosen); 0 disables lookups. */
export declare const DEFAULT_LOOKUP_ROUNDS = 3;
/**
 * Upper bound on lookup rounds. Neither the host settings form nor the schema bounds a
 * number field, and every round is one more model call the user waits on with the
 * composer, so the setting is capped at a value with headroom over the default.
 */
export declare const MAX_LOOKUP_ROUNDS = 10;
/**
 * Whether inspiration prompts run on their own after every agent reply when nothing is saved.
 * Off: the user makes it the default on the settings page (user decision), since it costs one
 * model call per agent reply.
 */
export declare const DEFAULT_AUTO_INSPIRATION = false;
/** Whether the multi-draft list is available when nothing is saved (user-chosen: off). */
export declare const DEFAULT_MULTI_DRAFTS_ENABLED = false;
/** Keep sidebar rewrite indicators visible unless explicitly turned off. */
export declare const DEFAULT_SHOW_SIDEBAR_REFINE_STATUS = true;
export declare const SHOW_SIDEBAR_REFINE_STATUS_FIELD = "showSidebarRefineStatus";
/** Recognize the old physical chord when it is explicitly saved. */
export declare const BOTH_SHIFT_SHORTCUT = "ShiftLeft+ShiftRight";
export declare const DEFAULT_REFINE_AND_SEND = true;
export declare const SHORTCUT_DEFAULTS: {
    readonly refineShortcut: "Ctrl+P";
    readonly refineAndSendShortcut: "Ctrl+Shift+P";
    readonly nextDraftShortcut: "Ctrl+[";
    readonly revertShortcut: "";
    readonly retryShortcut: "";
    readonly iterateShortcut: "";
};
export type ShortcutField = keyof typeof SHORTCUT_DEFAULTS;
/** Empty disables the binding; ordinary keys require Ctrl, Alt or Meta. */
export declare const REFINE_SHORTCUT_PATTERN: RegExp;
export declare function shortcutOf(field: ShortcutField, value: unknown): string;
/**
 * Whether a value is one of a closed set of choices.
 *
 * @param value - anything.
 * @param allowed - the choices.
 * @returns true when `value` is one of them.
 */
export declare function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T;
