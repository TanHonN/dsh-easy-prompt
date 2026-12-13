/**
 * The plugin's settings section on the DSH 0.2+ Plugins page (`plugins.bundle.config`).
 *
 * Fields are the host Config's `.volatile()` keys, edited through the host's shared
 * `configForms` entry form and saved together with the host `SettingsForm` (staged:
 * only Save writes). Holding and sliding the composer star also picks the improvement mode
 * (mode.ts): it writes the same field at once through the same entry form, so the two stay in sync.
 *
 * Host primitives are reached through the runtime `require` the module loader gives the
 * bundle, and described structurally here, so a primitives version skew degrades to "no
 * settings section" instead of breaking the composer button.
 *
 * @module dsh-easy-prompt/client/settings
 */

import React from 'react'
import {
  BOTH_SHIFT_SHORTCUT, CONVERSATION_EFFORT_VALUES, DEFAULT_AUTO_INSPIRATION, DEFAULT_CONVERSATION_EFFORT, DEFAULT_LOOKUP_ROUNDS, DEFAULT_MAX_QUESTIONS, DEFAULT_MODE, DEFAULT_MODEL_SOURCE, DEFAULT_MULTI_DRAFTS_ENABLED, DEFAULT_REFINE_AND_SEND,
  DEFAULT_SHOW_SIDEBAR_REFINE_STATUS, DEFAULT_COMPLETION_ANSWERS, DEFAULT_COMPLETION_ROUNDS, DEFAULT_COMPLETION_WEB_SEARCH, MAX_LOOKUP_ROUNDS, MAX_COMPLETION_ANSWERS, MAX_COMPLETION_ROUNDS,
  MIN_LOOKUP_ROUNDS, MIN_MAX_QUESTIONS, MIN_COMPLETION_ANSWERS, MIN_COMPLETION_ROUNDS, MODE_VALUES, MODEL_SOURCE_VALUES, REFINE_SHORTCUT_PATTERN, SHORTCUT_DEFAULTS, SHOW_SIDEBAR_REFINE_STATUS_FIELD, isOneOf, shortcutOf, type ConversationEffort, type Mode, type ModelSource as Source, type ShortcutField,
} from '../settings-fields.js'
import type { TFn } from './locales.js'
import { isShortcutComposition, refineShortcutFromKey } from './shortcut.js'

/** Keys of the profile entry (configForms) and package (plugins.bundle.config). */
export { PLUGIN_ID as ENTRY_ID, PLUGIN_ID as PACKAGE_NAME } from '../api-routes.js'

// The DSH slot renderer turns this source name into a selector hook prop.
export const SETTINGS_STATE_SOURCE = 'settingsState'
const SETTINGS_STATE_HOOK: `use${Capitalize<typeof SETTINGS_STATE_SOURCE>}` = 'useSettingsState'

/** Field names, as declared in the host Config. */
export const FIELD = {
  mode: 'defaultMode',
  source: 'modelSource',
  provider: 'provider',
  model: 'model',
  effort: 'dedicatedReasoningEffort',
  conversationEffort: 'conversationReasoningEffort',
  maxQuestions: 'maxQuestions',
  lookupRounds: 'sessionLookupRounds',
  completionAnswers: 'completionAnswers',
  completionRounds: 'completionRounds',
  completionWeb: 'completionWebSearch',
  autoInspiration: 'autoInspiration',
  multiDraftsEnabled: 'multiDraftsEnabled',
  refineAndSend: 'refineAndSend',
  /** The first-use window was shown or dismissed (see onboarding.ts); no settings-page row. */
  onboardingSeen: 'onboardingSeen',
} as const

/** Bounds and placeholder of one whole-number field; must match the host Config schema. */
interface NumberSpec {
  readonly field: string
  readonly min: number
  readonly max: number
  /** Shown when the field is empty: the host default. */
  readonly fallback: number
  readonly label: string
  readonly hint: string
}

/** The whole-number fields, bounded by the same constants as the host Config schema. */
const NUMBER_FIELDS = {
  maxQuestions: { field: FIELD.maxQuestions, min: MIN_MAX_QUESTIONS, max: Infinity, fallback: DEFAULT_MAX_QUESTIONS, label: 'settingsMaxQuestions', hint: 'settingsMaxQuestionsHint' },
  lookupRounds: { field: FIELD.lookupRounds, min: MIN_LOOKUP_ROUNDS, max: MAX_LOOKUP_ROUNDS, fallback: DEFAULT_LOOKUP_ROUNDS, label: 'settingsLookupRounds', hint: 'settingsLookupRoundsHint' },
  completionAnswers: { field: FIELD.completionAnswers, min: MIN_COMPLETION_ANSWERS, max: MAX_COMPLETION_ANSWERS, fallback: DEFAULT_COMPLETION_ANSWERS, label: 'settingsCompletionCandidateAnswers', hint: 'settingsCompletionCandidateAnswersHint' },
  completionRounds: { field: FIELD.completionRounds, min: MIN_COMPLETION_ROUNDS, max: MAX_COMPLETION_ROUNDS, fallback: DEFAULT_COMPLETION_ROUNDS, label: 'settingsCompletionRounds', hint: 'settingsCompletionRoundsHint' },
} as const satisfies Record<string, NumberSpec>

const SHORTCUT_ROWS = [
  { field: 'refineShortcut', label: 'settingsShortcutRefine' },
  { field: 'refineAndSendShortcut', label: 'buttonSend', requiresSend: true },
  { field: 'revertShortcut', label: 'revert' },
  { field: 'retryShortcut', label: 'retry' },
  { field: 'iterateShortcut', label: 'iterate' },
] as const satisfies readonly { field: ShortcutField; label: string; requiresSend?: boolean }[]

function shortcutConflict(shortcuts: Readonly<Record<ShortcutField, string>>, refineAndSend: boolean): boolean {
  // A disabled send action cannot be invoked or edited, so its saved binding must not block Save.
  const bound = SHORTCUT_ROWS
    .filter((spec) => !('requiresSend' in spec && spec.requiresSend) || refineAndSend)
    .map(({ field }) => shortcuts[field])
    .filter(Boolean)
  return new Set(bound).size !== bound.length
}

type NumberKey = keyof typeof NUMBER_FIELDS
/** The number fields in display order. */
const NUMBER_KEYS = Object.keys(NUMBER_FIELDS) as NumberKey[]

/**
 * Label and description (hint) of each mode; the settings page shows both, the first-use window
 * the descriptions. The settings page's display order comes from MODE_VALUES.
 */
export const MODE_COPY: Readonly<Record<Mode, { readonly label: string; readonly hint: string }>> = {
  standard: { label: 'modeStandard', hint: 'modeStandardHint' },
  detailed: { label: 'modeDetailed', hint: 'modeDetailedHint' },
  light: { label: 'modeLight', hint: 'modeLightHint' },
}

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
  /** Draft text for the number of candidate answers per Completion click; empty means the default. */
  completionAnswers: string
  /** Draft text of the lookup rounds per Completion click; empty means the default. */
  completionRounds: string
  /** Whether Completion may search the web, as staged (the default when nothing is saved). */
  completionWebSearch: boolean
  /** Whether inspiration prompts run on their own after each agent reply, as staged. */
  autoInspiration: boolean
  /** Whether the multi-draft list is shown, as staged. */
  multiDraftsEnabled: boolean
  showSidebarRefineStatus: boolean
  refineAndSend: boolean
  catalog: { status: 'idle' | 'loading' | 'ready' | 'error'; groups: readonly CatalogGroup[] }
}

/** Separator inside the `<select>` value; provider/model ids never contain it. */
const ROUTE_SEP = '\u0000'

/** Session projections may also carry adapter-specific ids. */
export function effortLabel(value: string | undefined, t: TFn): string {
  if (value === undefined) return t('settingsEffortDefault')
  return isOneOf(value, CONVERSATION_EFFORT_VALUES) ? t('effort_' + value) : value
}

/** Mode, source and conversation effort fields store a closed set; anything else reads as the default. */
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
    primitives.settingsTextField(FIELD.mode),
    primitives.settingsTextField(FIELD.source),
    primitives.settingsTextField(FIELD.provider),
    primitives.settingsTextField(FIELD.model),
    primitives.settingsTextField(FIELD.effort),
    primitives.settingsTextField(FIELD.conversationEffort),
    ...NUMBER_KEYS.map((key) => primitives.settingsNumberField(NUMBER_FIELDS[key].field)),
    settingsFlagField(FIELD.completionWeb),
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
    const shortcuts = Object.fromEntries(SHORTCUT_ROWS.map(({ field }) => [field, shortcutOf(field, form.field(field).text)])) as Record<ShortcutField, string>
    const refineAndSend = flagOf(form.field(FIELD.refineAndSend).text, DEFAULT_REFINE_AND_SEND)
    const shell = form.shell()
    return {
      ...shell,
      // "Dedicated" without a model would silently fall back to the conversation's
      // model, so it blocks the save instead. The host schema rejects a number outside
      // its bounds or a fraction, so those block the save here too.
      invalid: shell.invalid || (source === 'dedicated' && (provider === '' || model === ''))
        || NUMBER_KEYS.some((key) => !validNumber(numbers[key], NUMBER_FIELDS[key])) || shortcutConflict(shortcuts, refineAndSend),
      mode: pick<Mode>(form.field(FIELD.mode).text, MODE_VALUES, DEFAULT_MODE),
      source,
      provider,
      model,
      effort: form.field(FIELD.effort).text,
      conversationEffort: pick(form.field(FIELD.conversationEffort).text, CONVERSATION_EFFORT_VALUES, DEFAULT_CONVERSATION_EFFORT),
      ...numbers,
      completionWebSearch: flagOf(form.field(FIELD.completionWeb).text, DEFAULT_COMPLETION_WEB_SEARCH),
      autoInspiration: flagOf(form.field(FIELD.autoInspiration).text, DEFAULT_AUTO_INSPIRATION),
      multiDraftsEnabled: flagOf(form.field(FIELD.multiDraftsEnabled).text, DEFAULT_MULTI_DRAFTS_ENABLED),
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
      if (!shortcutConflict(snapshot, snapshot.refineAndSend)) base.save()
    },
    discard: base.discard,
    setMode: (mode) => { base.edit(FIELD.mode, mode) },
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
    setCompletionCandidateAnswers: (text) => { base.edit(FIELD.completionAnswers, text) },
    setCompletionRounds: (text) => { base.edit(FIELD.completionRounds, text) },
    setCompletionWebSearch: (on) => { base.edit(FIELD.completionWeb, on ? FLAG_TEXT.on : FLAG_TEXT.off) },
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
function validNumber(text: string, spec: NumberSpec): boolean {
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
  setCompletionCandidateAnswers(text: string): void
  setCompletionRounds(text: string): void
  setCompletionWebSearch(on: boolean): void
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

/** One shortcut: bind on the Record button, keep the value staged for the form's Save. */
function ShortcutRecorder({ label, value, fallback, edit, disabled, disabledHint, t }: {
  label: string; value: string; fallback: string; edit(shortcut: string): void; disabled: boolean; disabledHint?: string; t: TFn
}): React.ReactElement {
  const [status, setStatus] = React.useState<'idle' | 'recording' | 'invalid'>('idle')
  const recordButton = React.useRef<HTMLButtonElement>(null)
  const actionsMenu = React.useRef<HTMLDetailsElement>(null)
  const labelId = React.useId()
  const disabledHintId = React.useId()
  React.useEffect(() => { if (disabled) setStatus('idle') }, [disabled])
  const recording = status !== 'idle' && !disabled
  const canRestore = fallback !== '' && value !== fallback
  const canClear = value !== ''
  const canOpenActions = canRestore || canClear
  const recordLabel = t(recording ? 'settingsShortcutCancel' : value === '' ? 'settingsShortcutRecord' : 'settingsShortcutChange')
  const stop = (): void => setStatus('idle')
  const changeAndFocus = (next: string): void => {
    edit(next)
    stop()
    if (actionsMenu.current !== null) actionsMenu.current.open = false
    recordButton.current?.focus()
  }
  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>): void => {
    if (!recording || isShortcutComposition(event.nativeEvent) || event.key === 'Tab') return
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) return
    if (event.key === 'Escape') { stop(); return }
    if (['Control', 'Alt', 'Meta', 'Shift'].includes(event.key)) return
    const next = refineShortcutFromKey(event.nativeEvent)
    if (next === undefined) { setStatus('invalid'); return }
    edit(next)
    stop()
  }
  const keyNames = value === '' || value === BOTH_SHIFT_SHORTCUT ? [] : value.split('+')
  return React.createElement('div', {
    className: 'dsep-set-shortcut', role: 'group', 'aria-labelledby': labelId,
    'aria-describedby': disabledHint !== undefined ? disabledHintId : undefined,
    'aria-disabled': disabled, 'data-disabled': disabled ? 'true' : 'false',
    'data-recording': recording ? 'true' : 'false', 'data-invalid': status === 'invalid' ? 'true' : 'false',
  },
  React.createElement('span', { id: labelId, className: 'dsep-set-shortcut-label' }, label),
  React.createElement('span', { className: 'dsep-set-sr-only' }, value === BOTH_SHIFT_SHORTCUT ? t('settingsShortcutBothShift') : value || t('settingsShortcutUnset')),
  value !== '' ? React.createElement('span', { className: 'dsep-set-shortcut-keycaps', 'aria-hidden': true },
    value === BOTH_SHIFT_SHORTCUT
      ? [
        React.createElement('kbd', { key: 'left' }, '⇧ L'),
        React.createElement('span', { key: 'right-group', className: 'dsep-set-key-group' },
          React.createElement('span', { className: 'dsep-set-key-plus' }, '+'), React.createElement('kbd', null, '⇧ R')),
      ]
      : keyNames.map((key, index) => React.createElement('span', { key: 'key-group-' + String(index), className: 'dsep-set-key-group' },
        ...(index === 0 ? [] : [React.createElement('span', { key: 'plus', className: 'dsep-set-key-plus' }, '+')]),
        React.createElement('kbd', { key: 'key' }, key))))
    : React.createElement('span', { className: 'dsep-set-shortcut-unset', 'aria-hidden': true }, t('settingsShortcutUnset')),
  React.createElement('div', { className: 'dsep-set-shortcut-actions' },
    recording ? React.createElement('span', { className: 'dsep-set-shortcut-capture', 'aria-hidden': true }, '…') : null,
    React.createElement('button', {
      ref: recordButton, type: 'button', className: 'dsep-set-shortcut-button dsep-set-shortcut-record', disabled,
      'aria-label': label + ' · ' + recordLabel,
      'aria-pressed': recording,
      onClick: () => setStatus(recording ? 'idle' : 'recording'), onKeyDown, onBlur: stop,
    }, recordLabel),
    canOpenActions ? React.createElement('details', {
      ref: actionsMenu, className: 'dsep-set-shortcut-menu',
      onBlur: (event: React.FocusEvent<HTMLDetailsElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) event.currentTarget.open = false
      },
      onKeyDown: (event: React.KeyboardEvent<HTMLDetailsElement>) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        if (actionsMenu.current !== null) {
          actionsMenu.current.open = false
          actionsMenu.current.querySelector('summary')?.focus()
        }
      },
    },
    React.createElement('summary', {
      className: 'dsep-set-shortcut-more', 'aria-label': label + ' · ' + t('settingsShortcutMore'),
      'aria-disabled': disabled,
      onClick: (event: React.MouseEvent<HTMLElement>) => { if (disabled) event.preventDefault() },
    }, '⋯'),
    React.createElement('div', { className: 'dsep-set-shortcut-menu-items' },
      canClear ? React.createElement('button', {
        type: 'button', className: 'dsep-set-shortcut-menu-item', disabled,
        onClick: () => changeAndFocus(''),
      }, t('settingsShortcutClear')) : null,
      canRestore ? React.createElement('button', {
        type: 'button', className: 'dsep-set-shortcut-menu-item', disabled,
        onClick: () => changeAndFocus(fallback),
      }, t('settingsShortcutRestore')) : null)) : null),
    disabled && disabledHint !== undefined
      ? React.createElement('span', { id: disabledHintId, className: 'dsep-set-shortcut-disabled' }, disabledHint) : null,
    React.createElement('span', { className: 'dsep-set-shortcut-status', role: 'status', 'aria-live': 'polite' }, recording
      ? t(status === 'invalid' ? 'settingsShortcutInvalid' : 'settingsShortcutWaiting') : null))
}


/**
 * Render the settings section.
 *
 * @param primitives - host settings primitives.
 * @returns the slot component.
 */
export function SettingsSection(primitives: Primitives): (props: SettingsProps) => React.ReactElement | null {
  const { SettingsForm, SegmentedControl, Switch } = primitives
  return function PromptSettings(props: SettingsProps): React.ReactElement | null {
    const { t } = props
    const state = props[SETTINGS_STATE_HOOK]((s) => s)
    const baseId = React.useId()
    if (props.view === 'summary') return null
    const disabled = !state.writable || state.saving

    const models = state.catalog.groups.flatMap((group) => group.models.map((model) => ({ group, model })))
    const current = models.find((m) => m.group.id === state.provider && m.model.id === state.model)
    const efforts = current?.model.reasoning?.efforts ?? []
    const routeValue = state.provider !== '' && state.model !== '' ? state.provider + ROUTE_SEP + state.model : ''

    const row = (label: string, hint: string | undefined, control: React.ReactNode, tip?: string): React.ReactElement =>
      React.createElement('div', { className: 'dsep-set-row' },
        React.createElement('div', { className: 'dsep-set-text' },
          React.createElement('div', { className: 'dsep-set-label' }, label),
          hint !== undefined ? React.createElement('div', { className: 'dsep-set-hint' }, hint) : null,
          tip !== undefined ? React.createElement('div', { className: 'dsep-set-hint dsep-set-tip' }, tip) : null),
        React.createElement('div', { className: 'dsep-set-control' }, control))

    const section = (key: string, titleKey: string, hintKey: string | undefined, ...children: React.ReactNode[]): React.ReactElement => {
      const titleId = baseId + '-' + key + '-title'
      return React.createElement('section', { className: 'dsep-set-section', 'aria-labelledby': titleId },
        React.createElement('header', { className: 'dsep-set-section-head' },
          React.createElement('h3', { id: titleId, className: 'dsep-set-section-title' }, t(titleKey)),
          hintKey !== undefined ? React.createElement('p', { className: 'dsep-set-section-hint' }, t(hintKey)) : null),
        React.createElement('div', { className: 'dsep-set-section-body' }, ...children))
    }
    const subgroup = (key: string, titleKey: string, hintKey: string | undefined, ...children: React.ReactNode[]): React.ReactElement => {
      const titleId = baseId + '-' + key + '-title'
      return React.createElement('div', { className: 'dsep-set-subgroup', 'aria-labelledby': titleId },
        React.createElement('header', { className: 'dsep-set-subgroup-head' },
          React.createElement('h4', { id: titleId, className: 'dsep-set-subgroup-title' }, t(titleKey)),
          hintKey !== undefined ? React.createElement('p', { className: 'dsep-set-hint' }, t(hintKey)) : null),
        React.createElement('div', { className: 'dsep-set-subgroup-body' }, ...children))
    }

    // One whole-number row; every number field shares the same input and validation.
    const numberRow = (key: NumberKey, onEdit: (text: string) => void): React.ReactElement => {
      const spec: NumberSpec = NUMBER_FIELDS[key]
      const value = state[key]
      return row(t(spec.label), t(spec.hint),
        React.createElement('input', {
          className: 'dsep-set-number', type: 'number', min: spec.min,
          max: Number.isFinite(spec.max) ? spec.max : undefined, step: 1, inputMode: 'numeric',
          'aria-label': t(spec.label), placeholder: String(spec.fallback), value, disabled,
          'aria-invalid': !validNumber(value, spec),
          onChange: (event: React.ChangeEvent<HTMLInputElement>) => { onEdit(event.target.value) },
        }))
    }

    const modeRow = row(t('settingsMode'), t(MODE_COPY[state.mode].hint),
      React.createElement(SegmentedControl, {
        id: baseId + '-mode', value: state.mode, label: t('settingsMode'), disabled,
        options: MODE_VALUES.map((value) => ({ value, label: t(MODE_COPY[value].label) })),
        onChange: (next) => { props.setMode(next as Mode) },
      }), t('settingsModeDragHint'))
    const sourceRow = row(t('settingsModel'), state.source === 'dedicated' ? t('settingsModelDedicatedHint') : t('settingsModelConversationHint'),
      React.createElement(SegmentedControl, {
        id: baseId + '-source', value: state.source, label: t('settingsModel'), disabled,
        options: [{ value: 'conversation', label: t('settingsModelConversation') }, { value: 'dedicated', label: t('settingsModelDedicated') }],
        onChange: (next) => { props.setSource(next as Source) },
      }))
    const modelControls = state.source === 'dedicated'
      ? React.createElement('div', { className: 'dsep-set-dedicated' },
        state.catalog.status === 'error'
          ? React.createElement('p', { className: 'dsep-set-error', role: 'alert' }, t('settingsCatalogError'), ' ',
            React.createElement('button', { type: 'button', className: 'dsep-set-link', onClick: props.refreshCatalog }, t('settingsRetry')))
          : null,
        React.createElement('label', { className: 'dsep-set-field' },
          React.createElement('span', { className: 'dsep-set-label' }, t('settingsPickModel')),
          React.createElement('select', {
            className: 'dsep-set-select', value: routeValue,
            disabled: disabled || state.catalog.status === 'loading',
            onChange: (event: React.ChangeEvent<HTMLSelectElement>) => {
              const [provider = '', model = ''] = event.target.value.split(ROUTE_SEP)
              const picked = models.find((m) => m.group.id === provider && m.model.id === model)
              props.setRoute(provider, model, picked?.model.reasoning?.defaultEffort ?? '')
            },
          },
          React.createElement('option', { value: '', disabled: true },
            state.catalog.status === 'loading' ? t('settingsLoadingModels') : t('settingsChooseModel')),
          routeValue !== '' && current === undefined
            ? React.createElement('option', { value: routeValue }, state.provider + '/' + state.model + ' · ' + t('settingsUnavailableModel'))
            : null,
          ...state.catalog.groups.map((group) => React.createElement('optgroup', { key: group.id, label: group.name },
            ...group.models.map((model) => React.createElement('option', { key: model.id, value: group.id + ROUTE_SEP + model.id }, model.name)))))),
        efforts.length > 0
          ? React.createElement('label', { className: 'dsep-set-field' },
            React.createElement('span', { className: 'dsep-set-label' }, t('settingsEffort')),
            React.createElement('select', {
              className: 'dsep-set-select', value: state.effort, disabled,
              onChange: (event: React.ChangeEvent<HTMLSelectElement>) => { props.setEffort(event.target.value) },
            }, React.createElement('option', { value: '' }, t('settingsEffortDefault')),
            ...efforts.map((effort) => React.createElement('option', { key: effort.id, value: effort.id }, effort.name))))
          : null,
        state.provider === '' || state.model === ''
          ? React.createElement('p', { className: 'dsep-set-error' }, t('settingsPickModelRequired')) : null)
      : row(t('settingsConversationEffort'), t('settingsConversationEffortHint'),
        React.createElement('select', {
          className: 'dsep-set-select', 'aria-label': t('settingsConversationEffort'), value: state.conversationEffort, disabled,
          onChange: (event: React.ChangeEvent<HTMLSelectElement>) => { props.setConversationEffort(event.target.value) },
        }, CONVERSATION_EFFORT_VALUES.map((value) => React.createElement('option', { key: value, value }, effortLabel(value, t)))))
    const refineAndSendRow = row(t('settingsRefineAndSend'), t('settingsRefineAndSendHint'),
      React.createElement(Switch, {
        checked: state.refineAndSend, label: t('settingsRefineAndSend'), disabled,
        onChange: props.setRefineAndSend,
      }))
    const shortcutRow = (spec: typeof SHORTCUT_ROWS[number]): React.ReactElement => React.createElement(ShortcutRecorder, {
      key: spec.field, label: t(spec.label), value: state[spec.field], fallback: SHORTCUT_DEFAULTS[spec.field],
      edit: (shortcut) => { props.setShortcut(spec.field, shortcut) },
      disabled: disabled || ('requiresSend' in spec && spec.requiresSend && !state.refineAndSend),
      disabledHint: 'requiresSend' in spec && spec.requiresSend && !state.refineAndSend ? t('settingsShortcutDisabled') : undefined,
      t,
    })
    const shortcuts = section('shortcuts', 'settingsShortcut', 'settingsShortcutHint',
      subgroup('input-shortcuts', 'settingsShortcutInputGroup', undefined, shortcutRow(SHORTCUT_ROWS[0]), shortcutRow(SHORTCUT_ROWS[1])),
      subgroup('result-shortcuts', 'settingsShortcutResultGroup', 'settingsShortcutResultHint',
        shortcutRow(SHORTCUT_ROWS[2]), shortcutRow(SHORTCUT_ROWS[3]), shortcutRow(SHORTCUT_ROWS[4])),
      shortcutConflict(state, state.refineAndSend) ? React.createElement('p', { className: 'dsep-set-error', role: 'alert' }, t('settingsShortcutConflict')) : null)
    const multiDraftsRow = row(t('settingsMultiDrafts'), t('settingsMultiDraftsHint'),
      React.createElement(Switch, {
        checked: state.multiDraftsEnabled, label: t('settingsMultiDrafts'), disabled,
        onChange: props.setMultiDraftsEnabled,
      }))

    return React.createElement(SettingsForm, {
      labels: {
        unavailable: t('settingsUnavailable'), readOnly: t('settingsReadOnly'), saveFailed: t('settingsSaveFailed'),
        save: t('settingsSave'), saving: t('settingsSaving'),
      },
      state, onSave: props.save, onDiscard: props.discard,
    },
    React.createElement('div', { className: 'dsep-settings' },
      section('completion', 'settingsGroupImprove', 'settingsGroupImproveHint',
        modeRow, sourceRow, modelControls, refineAndSendRow),
      shortcuts,
      section('follow-up', 'settingsGroupFollowup', 'settingsGroupFollowupHint',
        subgroup('questions', 'settingsGroupQuestions', undefined,
          numberRow('maxQuestions', props.setMaxQuestions), numberRow('lookupRounds', props.setLookupRounds)),
        subgroup('completion', 'settingsGroupCandidateAnswers', 'settingsGroupCandidateAnswersHint',
          numberRow('completionAnswers', props.setCompletionCandidateAnswers), numberRow('completionRounds', props.setCompletionRounds),
          row(t('settingsCompletionWeb'), t('settingsCompletionWebHint'),
            React.createElement(Switch, {
              checked: state.completionWebSearch, label: t('settingsCompletionWeb'), disabled,
              onChange: (next) => { props.setCompletionWebSearch(next) },
            })))),
      section('display', 'settingsGroupDisplay', 'settingsGroupDisplayHint',
        row(t('settingsAutoInspiration'), t('settingsAutoInspirationHint'),
          React.createElement(Switch, {
              checked: state.autoInspiration, label: t('settingsAutoInspiration'), disabled,
              onChange: (next) => { props.setAutoInspiration(next) },
            })),
        multiDraftsRow,
        row(t('settingsSidebarRefineStatus'), undefined,
          React.createElement(Switch, {
            checked: state.showSidebarRefineStatus, label: t('settingsSidebarRefineStatus'), disabled,
            onChange: (next) => { props.setShowSidebarRefineStatus(next) },
          }))))
    )
  }
}
