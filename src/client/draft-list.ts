/** Multiple per-session prompt previews with one DSH-native editor. */
import React from 'react'
import type { TFn } from './locales.js'
import { useModeState } from './mode-state.js'
import { isDraftListOrComposerEvent, isShortcutComposition, useComposerShortcut } from './shortcut.js'
import { keepComposerFocus } from './ui-controls.js'
import {
  canLoadDraft, isStableDraftPhase, loadDraftSnapshot, snapshotForSave,
  type DraftInputActions, type DraftInputTriggers, type DraftSessionInput,
} from './draft-editor.js'
import {
  activateDraft, draftListFor, isBlankDraft, prepareDraftSelection, saveActiveDraft,
  subscribeDraftList,
} from './drafts.js'

export interface DraftListPanelProps {
  readonly sessionId?: string
  readonly useInput?: (selector: (state: unknown) => unknown) => unknown
  readonly inputActions?: DraftInputActions
  readonly sessionInput?: DraftSessionInput
  readonly inputTriggers?: DraftInputTriggers
  readonly t: TFn
}

interface EnabledDraftListPanelProps extends DraftListPanelProps {
  readonly nextDraftShortcut: string
}

const EMPTY_ARRAY: readonly unknown[] = Object.freeze([])
const EMPTY_LIST: ReturnType<typeof draftListFor> = Object.freeze({ items: [], activeId: '', activeHasAttachments: false })

function useDraftListVersion(sessionId: string | undefined): void {
  const [, setVersion] = React.useState(0)
  React.useLayoutEffect(() => {
    if (sessionId === undefined) return undefined
    return subscribeDraftList(sessionId, () => { setVersion((version: number) => version + 1) })
  }, [sessionId])
}

function isPlainEnter(event: React.KeyboardEvent): boolean {
  return event.key === 'Enter' && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey
    && !isShortcutComposition(event.nativeEvent)
}

export function DraftListPanel(props: DraftListPanelProps): React.ReactElement | null {
  const { multiDraftsEnabled, nextDraftShortcut } = useModeState(props.sessionId)
  return multiDraftsEnabled ? React.createElement(EnabledDraftListPanel, { ...props, nextDraftShortcut }) : null
}

function EnabledDraftListPanel(props: EnabledDraftListPanelProps): React.ReactElement | null {
  const { sessionId, useInput, inputActions, sessionInput, inputTriggers, nextDraftShortcut, t } = props
  const liveDraft = typeof useInput === 'function'
    ? useInput((state) => typeof (state as { draft?: unknown } | null)?.draft === 'string' ? (state as { draft: string }).draft : '') as string
    : ''
  const phase = typeof useInput === 'function'
    ? useInput((state) => (state as { phase?: unknown } | null)?.phase) as string | undefined
    : undefined
  const attachments = typeof useInput === 'function'
    ? useInput((state) => {
      const ids = (state as { attachmentIds?: unknown } | null)?.attachmentIds
      return Array.isArray(ids) ? ids : EMPTY_ARRAY
    }) as readonly string[]
    : EMPTY_ARRAY as readonly string[]
  const occurrences = typeof useInput === 'function'
    ? useInput((state) => {
      const values = (state as { occurrences?: unknown } | null)?.occurrences
      return Array.isArray(values) ? values : EMPTY_ARRAY
    })
    : EMPTY_ARRAY
  const claim = typeof useInput === 'function'
    ? useInput((state) => (state as { claim?: unknown } | null)?.claim)
    : undefined

  useDraftListVersion(sessionId)
  const rootRef = React.useRef<HTMLElement | null>(null)
  const switching = React.useRef(false)
  const enterTarget = React.useRef<string | null>(null)
  const restoreController = React.useRef<AbortController | null>(null)
  const beginClaimRestore = (): AbortSignal => {
    restoreController.current?.abort()
    const controller = new AbortController()
    restoreController.current = controller
    return controller.signal
  }
  React.useLayoutEffect(() => () => {
    enterTarget.current = null
    restoreController.current?.abort()
  }, [sessionId])

  const state = sessionId === undefined ? EMPTY_LIST : draftListFor(sessionId)
  const storedActive = state.items.find((item) => item.id === state.activeId)?.snapshot
  const attachmentsPresent = attachments.length > 0
  const phaseCanReplace = isStableDraftPhase(phase)

  React.useLayoutEffect(() => {
    if (sessionId === undefined || typeof useInput !== 'function' || !phaseCanReplace || switching.current
      || draftListFor(sessionId).activeId !== state.activeId) return
    // The native editor keeps the draft on send failure and clears committed content on success.
    // Ignore intermediate snapshots while it is getting the result, or while restoring a row.
    saveActiveDraft(sessionId, snapshotForSave(liveDraft, occurrences, claim, storedActive), attachmentsPresent)
  }, [sessionId, useInput, phaseCanReplace, state.activeId, storedActive, liveDraft, occurrences, claim, attachmentsPresent])

  const editor = {
    actions: inputActions, input: sessionInput, triggers: inputTriggers,
    notifyFailure: () => sessionInput?.notify('error', t('draftRestoreFailed')),
  }
  const claimOwner = (sessionId: string, id: string) => ({
    begin: beginClaimRestore,
    isCurrent: () => draftListFor(sessionId).activeId === id,
  })

  const load = (id: string): void => {
    if (sessionId === undefined || !phaseCanReplace || switching.current) return
    const latest = draftListFor(sessionId)
    if (latest.activeId !== state.activeId) return
    if (id === latest.activeId) { sessionInput?.focus(); return }
    const native = sessionInput?.state.getSnapshot()
    if (attachmentsPresent || (native !== undefined && (native.attachmentIds.length > 0
      || !isStableDraftPhase(native.phase)))) return
    const target = latest.items.find((item) => item.id === id)
    if (target === undefined || !canLoadDraft(target.snapshot, editor)) return
    const prior = latest.items.find((item) => item.id === latest.activeId)?.snapshot
    const current = native === undefined ? snapshotForSave(liveDraft, occurrences, claim, prior)
      : snapshotForSave(native.draft, native.occurrences, native.claim, prior)
    switching.current = true
    try {
      const snapshot = prepareDraftSelection(sessionId, id, current)
      if (snapshot === undefined) return
      restoreController.current?.abort()
      if (!loadDraftSnapshot(snapshot, editor, claimOwner(sessionId, id)) || !activateDraft(sessionId, id)) {
        loadDraftSnapshot(current, editor, claimOwner(sessionId, latest.activeId), false)
        return
      }
    } finally { switching.current = false }
    sessionInput?.focus()
  }

  const activeIndex = state.items.findIndex((item) => item.id === state.activeId)
  const next = state.items[activeIndex + 1] ?? state.items[0]
  const canCycle = next !== undefined && next.id !== state.activeId && phaseCanReplace
    && !attachmentsPresent && canLoadDraft(next.snapshot, editor)
  useComposerShortcut(() => { if (next !== undefined) load(next.id) }, nextDraftShortcut, canCycle, rootRef, isDraftListOrComposerEvent)

  if (sessionId === undefined || typeof useInput !== 'function') return null
  return React.createElement('section', { ref: rootRef, className: 'dsep-drafts', 'aria-label': t('draftListTitle') },
    React.createElement('div', { className: 'dsep-drafts-head' },
      React.createElement('span', { className: 'dsep-drafts-title' }, t('draftListTitle'))),
    React.createElement('ul', { className: 'dsep-drafts-list' },
      ...state.items.map((item) => {
        const active = item.id === state.activeId
        const hasUploads = active && (attachmentsPresent || state.activeHasAttachments)
        const empty = isBlankDraft(item.snapshot) && !hasUploads
        const title = item.snapshot.text || t(hasUploads ? 'draftWithAttachments' : 'draftEmpty')
        const canLoad = phaseCanReplace && (active ? sessionInput !== undefined
          : !attachmentsPresent && canLoadDraft(item.snapshot, editor))
        return React.createElement('li', {
          key: item.id, className: 'dsep-draft-row', 'data-active': active ? 'true' : 'false',
          'data-empty': empty ? 'true' : 'false',
        },
        React.createElement('button', {
          type: 'button', className: 'dsep-draft-preview', title, disabled: !canLoad,
          'aria-current': active ? true : undefined, onMouseDown: keepComposerFocus, onClick: () => { load(item.id) },
          // Move focus only after Enter is released so its repeat cannot send the newly loaded draft.
          onKeyDown: (event: React.KeyboardEvent) => {
            if (isPlainEnter(event)) {
              event.preventDefault()
              if (!event.repeat) enterTarget.current = item.id
            }
          },
          onKeyUp: (event: React.KeyboardEvent) => {
            if (event.key !== 'Enter' || enterTarget.current !== item.id) return
            enterTarget.current = null
            if (canLoad && isPlainEnter(event)) { event.preventDefault(); load(item.id) }
          },
          onBlur: () => { if (enterTarget.current === item.id) enterTarget.current = null },
        }, React.createElement('span', { className: 'dsep-draft-text' }, title)))
      })))
}
