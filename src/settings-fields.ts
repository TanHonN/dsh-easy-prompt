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
export const MODE_VALUES = ['standard', 'plan', 'argument'] as const
/** Settings-page model-source choices, in display order. */
export const MODEL_SOURCE_VALUES = ['conversation', 'dedicated'] as const

export const CONVERSATION_EFFORT_VALUES = ['follow', 'low', 'medium', 'high', 'xhigh', 'max'] as const
export type ConversationEffort = typeof CONVERSATION_EFFORT_VALUES[number]
export const DEFAULT_CONVERSATION_EFFORT: ConversationEffort = 'follow'

/** Enhancement mode. */
export type Mode = typeof MODE_VALUES[number]
/** Which model refines the prompt. */
export type ModelSource = typeof MODEL_SOURCE_VALUES[number]

/** Mode used when none is saved. */
export const DEFAULT_MODE: Mode = 'standard'
/** The existing profile field for these modes. */
export const MODE_FIELD = 'newMode'

export function savedMode(value: unknown): Mode {
  return isOneOf(value, MODE_VALUES) ? value : DEFAULT_MODE
}

/** Model source used when none is saved. */
export const DEFAULT_MODEL_SOURCE: ModelSource = 'conversation'

/** Fewest follow-up questions the cap may be set to. */
export const MIN_MAX_QUESTIONS = 1
/** Default cap on follow-up questions per refinement (user-chosen). */
export const DEFAULT_MAX_QUESTIONS = 5

/** Fewest lookup rounds; 0 turns session lookups off. */
export const MIN_LOOKUP_ROUNDS = 0
/** Default session lookup rounds per refinement (user-chosen); 0 disables lookups. */
export const DEFAULT_LOOKUP_ROUNDS = 3
/**
 * Upper bound on lookup rounds. Neither the host settings form nor the schema bounds a
 * number field, and every round is one more model call the user waits on with the
 * composer, so the setting is capped at a value with headroom over the default.
 */
export const MAX_LOOKUP_ROUNDS = 10

/**
 * Whether inspiration prompts run on their own after every agent reply when nothing is saved.
 * Off: the user makes it the default on the settings page (user decision), since it costs one
 * model call per agent reply.
 */
export const DEFAULT_AUTO_INSPIRATION = false

/** Whether the multi-draft list is available when nothing is saved (user-chosen: off). */
export const DEFAULT_MULTI_DRAFTS_ENABLED = false

/** Keep sidebar rewrite indicators visible unless explicitly turned off. */
export const DEFAULT_SHOW_SIDEBAR_REFINE_STATUS = true
export const SHOW_SIDEBAR_REFINE_STATUS_FIELD = 'showSidebarRefineStatus'

/** Recognize the old physical chord when it is explicitly saved. */
export const BOTH_SHIFT_SHORTCUT = 'ShiftLeft+ShiftRight'
export const DEFAULT_REFINE_AND_SEND = true

export const SHORTCUT_DEFAULTS = {
  refineShortcut: 'Ctrl+P',
  refineAndSendShortcut: 'Ctrl+Shift+P',
  nextDraftShortcut: 'Ctrl+[',
  revertShortcut: '',
  retryShortcut: '',
  iterateShortcut: '',
} as const
export type ShortcutField = keyof typeof SHORTCUT_DEFAULTS

/** Empty disables the binding; ordinary keys require Ctrl, Alt or Meta. */
export const REFINE_SHORTCUT_PATTERN = /^(?:|ShiftLeft\+ShiftRight|(?=(?:Ctrl|Alt|Meta)\+)(?:Ctrl\+)?(?:Alt\+)?(?:Meta\+)?(?:Shift\+)?(?:[A-Z0-9]|\[))$/u

export function shortcutOf(field: ShortcutField, value: unknown): string {
  return typeof value === 'string' && REFINE_SHORTCUT_PATTERN.test(value) ? value : SHORTCUT_DEFAULTS[field]
}

/**
 * Whether a value is one of a closed set of choices.
 *
 * @param value - anything.
 * @param allowed - the choices.
 * @returns true when `value` is one of them.
 */
export function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return (allowed as readonly unknown[]).includes(value)
}
