/** Multiple per-session prompt previews with one DSH-native editor. */
import React from 'react'
import type { TFn } from './locales.js'
import { useModeState } from './mode-state.js'
import { isDraftListOrComposerEvent, isShortcutComposition, useComposerShortcut } from './shortcut.js'
import { keepComposerFocus } from './ui-controls.js'
import {
  canLoadDraft, canSwitchDraftAttachments, isStableDraftPhase, loadDraftSnapshot, readDraftCommand, readNativeSnapshot,
  restoreDraftAttachments, snapshotForSave, switchDraftAttachments,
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
const EMPTY_LIST: ReturnType<typeof draftListFor> = Object.freeze({ items: [], activeId: '', selectionVersion: 0 })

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
  const liveRevision = useInput?.((state) => (state as { draftRev?: unknown } | null)?.draftRev)
  const phase = typeof useInput === 'function'
    ? useInput((state) => (state as { phase?: unknown } | null)?.phase) as string | undefined
    : undefined
  const attachments = typeof useInput === 'function'
    ? useInput((state) => {
      const ids = (state as { attachmentIds?: unknown } | null)?.attachmentIds
      return Array.isArray(ids) ? ids : EMPTY_ARRAY
    }) as readonly string[]
    : EMPTY_ARRAY as readonly string[]
  const occurrences = useInput?.((state) => (state as { occurrences?: unknown } | null)?.occurrences)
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
  // The native composer is the active draft's visible surface. The list contains only
  // parked drafts; the active item remains in the session store for persistence/switching.
  const parkedItems = state.items.filter((item) => item.id !== state.activeId)
  const storedActive = state.items.find((item) => item.id === state.activeId)?.snapshot
  const phaseCanReplace = isStableDraftPhase(phase)

  React.useLayoutEffect(() => {
    if (sessionId === undefined || typeof useInput !== 'function' || !phaseCanReplace || switching.current
      || draftListFor(sessionId).activeId !== state.activeId) return
    // The native editor keeps the draft on send failure and clears committed content on success.
    // Ignore intermediate snapshots while it is getting the result, or while restoring a row.
    const command = readDraftCommand(claim, sessionInput, liveRevision)
    saveActiveDraft(sessionId, snapshotForSave(liveDraft, occurrences, command, storedActive, readNativeSnapshot(sessionInput)), attachments)
  }, [sessionId, useInput, sessionInput, phaseCanReplace, state.activeId, storedActive, liveDraft, liveRevision, occurrences, claim, attachments])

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
    if (native !== undefined && !isStableDraftPhase(native.phase)) return
    const target = latest.items.find((item) => item.id === id)
    if (target === undefined || !canLoadDraft(target.snapshot, editor)) return
    const currentAttachmentIds = native?.attachmentIds ?? attachments
    if (!canSwitchDraftAttachments(sessionInput, currentAttachmentIds, target.attachmentIds)) return
    const prior = latest.items.find((item) => item.id === latest.activeId)?.snapshot
    const command = readDraftCommand(native === undefined ? claim : native.claim, sessionInput, native?.draftRev ?? liveRevision)
    const current = native === undefined ? snapshotForSave(liveDraft, occurrences, command, prior)
      : snapshotForSave(native.draft, native.occurrences, command, prior, readNativeSnapshot(sessionInput))
    switching.current = true
    try {
      const selection = prepareDraftSelection(sessionId, id, current, currentAttachmentIds)
      if (selection === undefined) return
      restoreController.current?.abort()
      if (!loadDraftSnapshot(selection.snapshot, editor, claimOwner(sessionId, id))) {
        loadDraftSnapshot(current, editor, claimOwner(sessionId, latest.activeId), false)
        return
      }

      const rollback = (): void => {
        restoreController.current?.abort()
        restoreDraftAttachments(sessionInput, currentAttachmentIds, selection.attachmentIds)
        loadDraftSnapshot(current, editor, claimOwner(sessionId, latest.activeId), false)
        editor.notifyFailure()
      }
      let switched = false
      try {
        switched = switchDraftAttachments(sessionInput, currentAttachmentIds, selection.attachmentIds)
          && activateDraft(sessionId, id)
      } catch { /* The native editor threw before the switch could finish. */ }
      if (!switched) { rollback(); return }
    } finally { switching.current = false }
    sessionInput?.focus()
  }

  const activeIndex = state.items.findIndex((item) => item.id === state.activeId)
  const next = state.items[activeIndex + 1] ?? state.items[0]
  const canCycle = next !== undefined && next.id !== state.activeId && phaseCanReplace
    && canSwitchDraftAttachments(sessionInput, attachments, next.attachmentIds)
    && canLoadDraft(next.snapshot, editor)
  useComposerShortcut(() => { if (next !== undefined) load(next.id) }, nextDraftShortcut, canCycle, rootRef, isDraftListOrComposerEvent)

  if (sessionId === undefined || typeof useInput !== 'function' || parkedItems.length === 0) return null
  return React.createElement('section', { ref: rootRef, className: 'dsep-drafts', 'aria-label': t('draftListTitle') },
    React.createElement('ul', { className: 'dsep-drafts-list' },
       ...parkedItems.map((item) => {
         const attachmentCount = item.attachmentIds.length
         const hasUploads = attachmentCount > 0
         const empty = isBlankDraft(item.snapshot, item.attachmentIds)
         const title = item.snapshot.text || t(hasUploads ? 'draftWithAttachments' : 'draftEmpty')
         const canLoad = phaseCanReplace
           && canSwitchDraftAttachments(sessionInput, attachments, item.attachmentIds)
           && canLoadDraft(item.snapshot, editor)
         return React.createElement('li', {
           key: item.id, className: 'dsep-draft-row',
           'data-empty': empty ? 'true' : 'false', 'data-attachment-count': String(attachmentCount),
         },
         React.createElement('button', {
           type: 'button', className: 'dsep-draft-preview', title, disabled: !canLoad,
           'aria-label': hasUploads ? `${title} · ${t('draftWithAttachments')}: ${attachmentCount}` : title,
           onMouseDown: keepComposerFocus, onClick: () => { load(item.id) },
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
        }, React.createElement('span', { className: 'dsep-draft-text' }, title),
        hasUploads ? React.createElement('span', { className: 'dsep-draft-attachment-count', 'aria-hidden': true }, String(attachmentCount)) : null))
      })))
}
