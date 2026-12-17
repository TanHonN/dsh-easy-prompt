/**
 * The plugin's settings section on the DSH 0.2+ Plugins page (`plugins.bundle.config`).
 *
 * This module builds the staged settings model and its actions. The React view is in
 * settings-view.ts; the composer mode selector reads the profile default but stores each session's
 * active choice separately.
 *
 * Host primitives are reached through the runtime `require` the module loader gives the
 * bundle, and described structurally here, so a primitives version skew degrades to "no
 * settings section" instead of breaking the composer button.
 *
 * @module dsh-easy-prompt/client/settings
 */

import type * as React from 'react'
import {
  CONVERSATION_EFFORT_VALUES, DEFAULT_AUTO_INSPIRATION, DEFAULT_CONVERSATION_EFFORT,
  DEFAULT_LOOKUP_ROUNDS, DEFAULT_MAX_QUESTIONS, DEFAULT_MODEL_SOURCE, DEFAULT_MULTI_DRAFTS_ENABLED, DEFAULT_REFINE_AND_SEND,
  DEFAULT_SHOW_SIDEBAR_REFINE_STATUS, MAX_LOOKUP_ROUNDS, MIN_LOOKUP_ROUNDS, MIN_MAX_QUESTIONS, MODE_FIELD, MODE_VALUES,
  MODEL_SOURCE_VALUES, REFINE_SHORTCUT_PATTERN, SHORTCUT_DEFAULTS, SHOW_SIDEBAR_REFINE_STATUS_FIELD,
  isOneOf, savedMode, shortcutOf, type ConversationEffort, type Mode, type ModelSource as Source, type ShortcutField,
} from '../settings-fields.js'
import type { TFn } from './locales.js'

/** Keys of the profile entry (configForms) and package (plugins.bundle.config). */
export { PLUGIN_ID as ENTRY_ID, PLUGIN_ID as PACKAGE_NAME } from '../api-routes.js'

// The DSH slot renderer turns this source name into a selector hook prop.
export const SETTINGS_STATE_SOURCE = 'settingsState'
export const SETTINGS_STATE_HOOK: `use${Capitalize<typeof SETTINGS_STATE_SOURCE>}` = 'useSettingsState'

/** Field names, as declared in the host Config. */
export const FIELD = {
  source: 'modelSource',
  provider: 'provider',
  model: 'model',
  effort: 'dedicatedReasoningEffort',
  conversationEffort: 'conversationReasoningEffort',
  maxQuestions: 'maxQuestions',
  lookupRounds: 'sessionLookupRounds',
  autoInspiration: 'autoInspiration',
  multiDraftsEnabled: 'multiDraftsEnabled',
  refineAndSend: 'refineAndSend',
  /** The first-use window was shown or dismissed (see onboarding.ts); no settings-page row. */
  onboardingSeen: 'onboardingSeen',
} as const

/** Bounds and placeholder of one whole-number field; must match the host Config schema. */
export interface NumberSpec {
  readonly field: string
  readonly min: number
  readonly max: number
  /** Shown when the field is empty: the host default. */
  readonly fallback: number
  readonly label: string
  readonly hint: string
}

/** The whole-number fields, bounded by the same constants as the host Config schema. */
export const NUMBER_FIELDS = {
  maxQuestions: { field: FIELD.maxQuestions, min: MIN_MAX_QUESTIONS, max: Infinity, fallback: DEFAULT_MAX_QUESTIONS, label: 'settingsMaxQuestions', hint: 'settingsMaxQuestionsHint' },
  lookupRounds: { field: FIELD.lookupRounds, min: MIN_LOOKUP_ROUNDS, max: MAX_LOOKUP_ROUNDS, fallback: DEFAULT_LOOKUP_ROUNDS, label: 'settingsLookupRounds', hint: 'settingsLookupRoundsHint' },
} as const satisfies Record<string, NumberSpec>

const NEXT_DRAFT_FIELD: ShortcutField = 'nextDraftShortcut'

export const SHORTCUT_ROWS = [
  { field: 'refineShortcut', label: 'settingsShortcutRefine' },
  { field: 'refineAndSendShortcut', label: 'buttonSend', requiresSend: true },
  { field: NEXT_DRAFT_FIELD, label: 'settingsShortcutNextDraft' },
  { field: 'revertShortcut', label: 'revert' },
  { field: 'retryShortcut', label: 'retry' },
  { field: 'iterateShortcut', label: 'iterate' },
] as const satisfies readonly { field: ShortcutField; label: string; requiresSend?: boolean }[]

// The next-draft command is not live while multiple drafts are disabled.
export function shortcutConflict(
  shortcuts: Readonly<Record<ShortcutField, string>>, refineAndSend: boolean, multiDraftsEnabled: boolean,
): boolean {
  // Disabled actions cannot be invoked, so their saved bindings must not block Save.
  const bound = SHORTCUT_ROWS
    .filter((spec) => !('requiresSend' in spec && spec.requiresSend) || refineAndSend)
    .filter((spec) => spec.field !== NEXT_DRAFT_FIELD || multiDraftsEnabled)
    .map(({ field }) => shortcuts[field])
    .filter(Boolean)
  return new Set(bound).size !== bound.length
}

export type NumberKey = keyof typeof NUMBER_FIELDS
/** The number fields in display order. */
export const NUMBER_KEYS = Object.keys(NUMBER_FIELDS) as NumberKey[]

/**
 * Draft text of an on/off field. The host form model stages every field as text and ships
 * only text and number specs, so a switch stages one of these and {@link settingsFlagField}
 * turns it into the boolean the host Config schema declares.
 */
const FLAG_TEXT = Object.freeze({ on: 'true', off: 'false' })

/**
 * Conversion spec of an on/off field, in the shape of the host's `settingsTextField`.
 *
 * @param field - field name in the host Config.
 * @returns the spec: an empty draft clears the field (the schema default applies again),
 *   'true'/'false' set it, anything else is invalid and blocks the save.
 */
function settingsFlagField(field: string): {
  field: string
  format: (value: unknown) => string
  parse: (text: string) => { kind: 'set'; value: boolean } | { kind: 'clear' } | undefined
} {
  return {
    field,
    format: (value) => value === true ? FLAG_TEXT.on : value === false ? FLAG_TEXT.off : '',
    parse: (text) => text === '' ? { kind: 'clear' }
      : text === FLAG_TEXT.on ? { kind: 'set', value: true }
        : text === FLAG_TEXT.off ? { kind: 'set', value: false } : undefined,
  }
}

/** A staged on/off draft as a boolean; empty (nothing saved) reads as the default. */
function flagOf(text: string, fallback: boolean): boolean {
  return text === FLAG_TEXT.on ? true : text === FLAG_TEXT.off ? false : fallback
}

/** One provider group of the host model catalog (`remote.session.modelCatalog()`). */
export interface CatalogGroup {
  readonly id: string
  readonly name: string
  readonly models: readonly {
    readonly id: string
    readonly name: string
    readonly reasoning?: { readonly efforts: readonly { readonly id: string; readonly name: string }[]; readonly defaultEffort?: string }
  }[]
}

interface FieldState { text: string; overridden: boolean; invalid: boolean }
interface Shell { available: boolean; writable: boolean; dirty: boolean; invalid: boolean; saving: boolean; failed: boolean }
interface Store<S> { getSnapshot(): S; subscribe(listener: () => void): () => void }
interface FormModel {
  bind<S>(project: () => S): Store<S>
  shell(): Shell
  field(name: string): FieldState
  actions(): { edit(field: string, text: string): void; resetField(field: string): void; save(): void; discard(): void }
  dispose(): void
}
/** The subset of `@deepseek-ai/dsh-client-ui-primitives` this section uses. */
export interface Primitives {
  SettingsFormModel: new (scope: unknown, specs: unknown[]) => FormModel
  settingsTextField(field: string): unknown
  settingsNumberField(field: string): unknown
  SettingsForm: React.ComponentType<{ labels: Record<string, string>; state: Shell; onSave: () => void; onDiscard: () => void; children?: React.ReactNode }>
  SegmentedControl: React.ComponentType<{ id: string; value: string; options: readonly { value: string; label: string }[]; onChange: (next: string) => void; label: string; disabled?: boolean }>
  Switch: React.ComponentType<{ checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }>
}

/** What the section renders. */
export interface SettingsState extends Shell, Record<ShortcutField, string> {
  mode: Mode
  source: Source
  provider: string
  model: string
  effort: string
  conversationEffort: ConversationEffort
  /** Draft text of the question cap; empty means the default. */
  maxQuestions: string
  /** Draft text of the rewrite's session lookup round limit; empty means the default. */
  lookupRounds: string
  /** Whether inspiration prompts run on their own after each agent reply, as staged. */
  autoInspiration: boolean
  /** Whether the multi-draft list is shown, as staged. */
  multiDraftsEnabled: boolean
  showSidebarRefineStatus: boolean
  refineAndSend: boolean
  catalog: { status: 'idle' | 'loading' | 'ready' | 'error'; groups: readonly CatalogGroup[] }
}

/** Separator inside the `<select>` value; provider/model ids never contain it. */
export const ROUTE_SEP = '\u0000'

/** Session projections may also carry adapter-specific ids. */
export function effortLabel(value: string | undefined, t: TFn): string {
  if (value === undefined) return t('settingsEffortDefault')
  return isOneOf(value, CONVERSATION_EFFORT_VALUES) ? t('effort_' + value) : value
}

/** Source and effort take a closed set of values; anything else reads as the default. */
function pick<T extends string>(text: string, allowed: readonly T[], fallback: T): T {
  return isOneOf(text, allowed) ? text : fallback
}

/**
 * Build the section's state store and actions over one configForms entry.
 *
 * @param primitives - host settings primitives.
 * @param scope - `configForms.get(ENTRY_ID)`.
 * @param loadCatalog - reads the host model catalog.
 * @returns the store, the actions the component injects, and a disposer.
 */
export function settingsSection(
  primitives: Primitives,
  scope: unknown,
  loadCatalog: () => Promise<readonly CatalogGroup[] | undefined>,
): { store: Store<SettingsState>; actions: SettingsActions; dispose: () => void } {
  const form = new primitives.SettingsFormModel(scope, [
    primitives.settingsTextField(MODE_FIELD),
    primitives.settingsTextField(FIELD.source),
    primitives.settingsTextField(FIELD.provider),
    primitives.settingsTextField(FIELD.model),
    primitives.settingsTextField(FIELD.effort),
    primitives.settingsTextField(FIELD.conversationEffort),
    ...NUMBER_KEYS.map((key) => primitives.settingsNumberField(NUMBER_FIELDS[key].field)),
    settingsFlagField(FIELD.autoInspiration),
    settingsFlagField(FIELD.multiDraftsEnabled),
    settingsFlagField(SHOW_SIDEBAR_REFINE_STATUS_FIELD),
    settingsFlagField(FIELD.refineAndSend),
    ...SHORTCUT_ROWS.map(({ field }) => ({
      field,
      format: (value: unknown) => shortcutOf(field, value),
      // Preserve an explicit unbind even if the field has a nonempty default.
      parse: (text: string) => REFINE_SHORTCUT_PATTERN.test(text) ? { kind: 'set', value: text } : undefined,
    })),
  ])
  let catalog: SettingsState['catalog'] = { status: 'idle', groups: [] }
  const catalogListeners = new Set<() => void>()
  const formStore = form.bind(() => {
    const source = pick<Source>(form.field(FIELD.source).text, MODEL_SOURCE_VALUES, DEFAULT_MODEL_SOURCE)
    const provider = form.field(FIELD.provider).text
    const model = form.field(FIELD.model).text
    const numbers = Object.fromEntries(NUMBER_KEYS.map((key) => [key, form.field(NUMBER_FIELDS[key].field).text])) as Record<NumberKey, string>
    const refineAndSend = flagOf(form.field(FIELD.refineAndSend).text, DEFAULT_REFINE_AND_SEND)
    const multiDraftsEnabled = flagOf(form.field(FIELD.multiDraftsEnabled).text, DEFAULT_MULTI_DRAFTS_ENABLED)
    const shortcuts = Object.fromEntries(SHORTCUT_ROWS.map(({ field }) => [field, shortcutOf(field, form.field(field).text)])) as Record<ShortcutField, string>
    const shell = form.shell()
    return {
      ...shell,
      // "Dedicated" without a model would silently fall back to the conversation's
      // model, so it blocks the save instead. The host schema rejects a number outside
      // its bounds or a fraction, so those block the save here too.
      invalid: shell.invalid || (source === 'dedicated' && (provider === '' || model === ''))
        || NUMBER_KEYS.some((key) => !validNumber(numbers[key], NUMBER_FIELDS[key]))
        || shortcutConflict(shortcuts, refineAndSend, multiDraftsEnabled),
      mode: savedMode(form.field(MODE_FIELD).text),
      source,
      provider,
      model,
      effort: form.field(FIELD.effort).text,
      conversationEffort: pick(form.field(FIELD.conversationEffort).text, CONVERSATION_EFFORT_VALUES, DEFAULT_CONVERSATION_EFFORT),
      ...numbers,
      autoInspiration: flagOf(form.field(FIELD.autoInspiration).text, DEFAULT_AUTO_INSPIRATION),
      multiDraftsEnabled,
      showSidebarRefineStatus: flagOf(form.field(SHOW_SIDEBAR_REFINE_STATUS_FIELD).text, DEFAULT_SHOW_SIDEBAR_REFINE_STATUS),
      refineAndSend,
      ...shortcuts,
    }
  })
  // The model catalog is fetched state, not form state: merge it in with a cached
  // snapshot so selectors see a stable reference between changes.
  let cachedForm: ReturnType<typeof formStore.getSnapshot> | undefined
  let cachedOut: SettingsState | undefined
  const stable: Store<SettingsState> = {
    getSnapshot: () => {
      const current = formStore.getSnapshot()
      if (cachedOut === undefined || cachedForm !== current || cachedOut.catalog !== catalog) {
        cachedForm = current
        cachedOut = { ...current, catalog }
      }
      return cachedOut
    },
    subscribe: (listener) => {
      catalogListeners.add(listener)
      const off = formStore.subscribe(listener)
      return () => { catalogListeners.delete(listener); off() }
    },
  }
  const setCatalog = (next: SettingsState['catalog']): void => {
    catalog = next
    for (const listener of catalogListeners) listener()
  }
  let disposed = false
  const refreshCatalog = (): void => {
    if (disposed || catalog.status === 'loading') return
    setCatalog({ status: 'loading', groups: catalog.groups })
    void loadCatalog().then((groups) => {
      if (!disposed) setCatalog(groups === undefined ? { status: 'error', groups: [] } : { status: 'ready', groups })
    }, () => { if (!disposed) setCatalog({ status: 'error', groups: [] }) })
  }
  const base = form.actions()
  const actions: SettingsActions = {
    save: () => {
      const snapshot = stable.getSnapshot()
      if (!shortcutConflict(snapshot, snapshot.refineAndSend, snapshot.multiDraftsEnabled)) base.save()
    },
    discard: base.discard,
    setMode: (mode) => {
      if (isOneOf(mode, MODE_VALUES)) base.edit(MODE_FIELD, mode)
    },
    setSource: (source) => {
      base.edit(FIELD.source, source)
      if (source === 'dedicated') refreshCatalog()
    },
    setRoute: (provider, model, effort) => {
      base.edit(FIELD.provider, provider)
      base.edit(FIELD.model, model)
      base.edit(FIELD.effort, effort)
    },
    setEffort: (effort) => { base.edit(FIELD.effort, effort) },
    setConversationEffort: (effort) => {
      if (isOneOf(effort, CONVERSATION_EFFORT_VALUES)) base.edit(FIELD.conversationEffort, effort)
    },
    setMaxQuestions: (text) => { base.edit(FIELD.maxQuestions, text) },
    setLookupRounds: (text) => { base.edit(FIELD.lookupRounds, text) },
    setAutoInspiration: (on) => { base.edit(FIELD.autoInspiration, on ? FLAG_TEXT.on : FLAG_TEXT.off) },
    setMultiDraftsEnabled: (on) => { base.edit(FIELD.multiDraftsEnabled, on ? FLAG_TEXT.on : FLAG_TEXT.off) },
    setShowSidebarRefineStatus: (on) => { base.edit(SHOW_SIDEBAR_REFINE_STATUS_FIELD, on ? FLAG_TEXT.on : FLAG_TEXT.off) },
    setRefineAndSend: (on) => { base.edit(FIELD.refineAndSend, on ? FLAG_TEXT.on : FLAG_TEXT.off) },
    setShortcut: (field, shortcut) => { base.edit(field, shortcutOf(field, shortcut)) },
    refreshCatalog,
  }
  if (stable.getSnapshot().source === 'dedicated') refreshCatalog()
  return { store: stable, actions, dispose: () => { disposed = true; form.dispose() } }
}

/** Empty (the default) or a whole number within the field's bounds. */
export function validNumber(text: string, spec: NumberSpec): boolean {
  if (text === '') return true
  const value = Number(text)
  return Number.isInteger(value) && value >= spec.min && value <= spec.max
}

/** Actions the section's slot entry injects. */
export interface SettingsActions {
  save(): void
  discard(): void
  setMode(mode: Mode): void
  setSource(source: Source): void
  setRoute(provider: string, model: string, effort: string): void
  setEffort(effort: string): void
  setConversationEffort(effort: string): void
  setMaxQuestions(text: string): void
  setLookupRounds(text: string): void
  setAutoInspiration(on: boolean): void
  setMultiDraftsEnabled(on: boolean): void
  setShowSidebarRefineStatus(on: boolean): void
  setRefineAndSend(on: boolean): void
  setShortcut(field: ShortcutField, shortcut: string): void
  refreshCatalog(): void
}

/** Props the slot hands the section: injected actions, bound hook, locale, view. */
export type SettingsProps = SettingsActions & {
  view: 'summary' | 'page'
  t: TFn
  [SETTINGS_STATE_HOOK]: (selector: (state: SettingsState) => SettingsState) => SettingsState
}
