/** React presentation for the staged plugin settings model. */
import React from 'react'
import {
  BOTH_SHIFT_SHORTCUT, CONVERSATION_EFFORT_VALUES, MODE_VALUES, SHORTCUT_DEFAULTS,
  type Mode, type ModelSource as Source,
} from '../settings-fields.js'
import { modeCopyFor, type TFn } from './locales.js'
import { isShortcutComposition, shortcutFromKey } from './shortcut.js'
import {
  FIELD, NUMBER_FIELDS, ROUTE_SEP, SETTINGS_STATE_HOOK, SHORTCUT_ROWS,
  effortLabel, shortcutConflict, validNumber,
  type NumberKey, type NumberSpec, type Primitives, type SettingsProps,
} from './settings.js'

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
    // Ctrl+[ may be reported as Escape by keyboard layouts that map the control
    // character that way; use it as the recorded physical bracket chord.
    if (event.key === 'Escape' && event.nativeEvent.code !== 'BracketLeft') { stop(); return }
    if (['Control', 'Alt', 'Meta', 'Shift'].includes(event.key)) return
    const next = shortcutFromKey(event.nativeEvent)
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

    const selectedModeCopy = modeCopyFor(state.mode)
    const modeRow = row(t('settingsMode'), t(selectedModeCopy.hint),
      React.createElement(SegmentedControl, {
        id: baseId + '-mode', value: state.mode, label: t('settingsMode'), disabled,
        options: MODE_VALUES.map((value) => ({ value, label: t(modeCopyFor(value).label) })),
        onChange: (next) => { props.setMode(next as Mode) },
      }), t('settingsModeDragHintGeneric'))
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
          ? React.createElement('label', { className: 'dsep-set-field dsep-set-effort-field' },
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
      subgroup('input-shortcuts', 'settingsShortcutInputGroup', undefined,
        shortcutRow(SHORTCUT_ROWS[0]), shortcutRow(SHORTCUT_ROWS[1]), shortcutRow(SHORTCUT_ROWS[2])),
      subgroup('result-shortcuts', 'settingsShortcutResultGroup', 'settingsShortcutResultHint',
        shortcutRow(SHORTCUT_ROWS[3]), shortcutRow(SHORTCUT_ROWS[4]), shortcutRow(SHORTCUT_ROWS[5])),
      shortcutConflict(state, state.refineAndSend, state.multiDraftsEnabled)
        ? React.createElement('p', { className: 'dsep-set-error', role: 'alert' }, t('settingsShortcutConflict')) : null)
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
      section('improve', 'settingsGroupImprove', 'settingsGroupImproveHint', modeRow, sourceRow, modelControls, refineAndSendRow),
      shortcuts,
      section('follow-up', 'settingsGroupFollowup', 'settingsGroupFollowupHint',
        subgroup('questions', 'settingsGroupQuestions', undefined,
          numberRow('maxQuestions', props.setMaxQuestions), numberRow('lookupRounds', props.setLookupRounds))),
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
