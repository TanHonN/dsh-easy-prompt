/** Multiple per-session prompt previews with one DSH-native editor. */
import React from 'react'
import type { TFn } from './locales.js'
import { useModeState } from './mode.js'
import {
  activateDraft, beginDraftSend, cancelDraftSend, commitDraftRemoval, draftListFor, insertDraftSnapshot, markDraftSendBusy,
  observeDraftSend, prepareDraftRemoval, prepareDraftSelection, prepareDraftSend, saveActiveDraft,
  subscribeDraftList, type DraftReference, type DraftSnapshot,
} from './drafts.js'

interface TokenSpan { readonly start: number; readonly end: number; readonly draftRev: number }
interface ComposerActionsFace {
  setDraft?(text: string): void
  captureInsertion?(): TokenSpan
  insertText?(text: string, span: TokenSpan): boolean
  submit?(): void
}
interface ComposerStateFace {
  readonly draft: string
  readonly phase: string
  readonly draftRev: number
  readonly attachmentIds: readonly string[]
  readonly occurrences: readonly DraftReference[]
  readonly claim?: { readonly token: string }
}
interface SessionInputFace {
  readonly state: { getSnapshot(): ComposerStateFace }
  setDraft(text: string): void
  beginCommand(claim: object, span: TokenSpan): boolean
  insertReference(reference: DraftReference, span: TokenSpan): boolean
  submit(mode?: 'queue' | 'steer', source?: 'click' | 'enter'): void
  focus(): void
  notify(level: 'info' | 'error', text: string): void
}
interface InputTriggersFace {
  resolveClaim(token: string, signal: AbortSignal): Promise<object | undefined>
}

export interface DraftListPanelProps {
  readonly sessionId?: string
  readonly useInput?: (selector: (state: unknown) => unknown) => unknown
  readonly inputActions?: ComposerActionsFace
  readonly sessionInput?: SessionInputFace
  readonly inputTriggers?: InputTriggersFace
  readonly t: TFn
}

const EMPTY_ARRAY: readonly unknown[] = Object.freeze([])
const EMPTY_LIST = Object.freeze({ items: [], activeId: '', pendingSend: null }) as ReturnType<typeof draftListFor>

function readOccurrence(value: unknown): DraftReference | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const item = value as Record<string, unknown>
  if (typeof item.source !== 'string' || typeof item.ref !== 'string' || typeof item.offset !== 'number'
    || typeof item.length !== 'number' || typeof item.label !== 'string' || typeof item.clipboardText !== 'string') return undefined
  const appearance = item.appearance
  if (appearance !== undefined && appearance !== 'session' && appearance !== 'file' && appearance !== 'folder') return undefined
  return {
    source: item.source, ref: item.ref, offset: item.offset, length: item.length,
    label: item.label, clipboardText: item.clipboardText,
    ...(appearance === undefined ? {} : { appearance }),
    ...(item.invalid === true ? { invalid: true } : {}),
  }
}

function snapshotOf(draft: string, occurrences: unknown, claim: unknown): DraftSnapshot {
  const references = Array.isArray(occurrences)
    ? occurrences.map(readOccurrence).filter((reference): reference is DraftReference => reference !== undefined)
      .sort((a, b) => a.offset - b.offset)
    : []
  const token = (claim as { token?: unknown } | null)?.token
  const snapshot: DraftSnapshot = {
    text: draft,
    references,
    ...(typeof token === 'string' && token !== '' ? { command: { token } } : {}),
  }
  return planReferenceInsertion(draft, references) === undefined ? { ...snapshot, references: [] } : snapshot
}

interface ReferenceInsertionPlan {
  readonly references: readonly DraftReference[]
  readonly seedText: string
  readonly paddingOffsets: readonly number[]
  seedOffset(reference: DraftReference): number
  needsPadding(reference: DraftReference): boolean
}

function planReferenceInsertion(text: string, source: readonly DraftReference[]): ReferenceInsertionPlan | undefined {
  const references = [...source].sort((a, b) => a.offset - b.offset)
  let previousEnd = 0
  for (const reference of references) {
    if (!Number.isInteger(reference.offset) || !Number.isInteger(reference.length)
      || reference.offset < previousEnd || reference.length <= 0
      || reference.offset + reference.length > text.length
      || reference.length !== reference.clipboardText.length
      || text.slice(reference.offset, reference.offset + reference.length) !== reference.clipboardText) return undefined
    previousEnd = reference.offset + reference.length
  }

  const paddingOffsets = references.filter((reference) =>
    text.slice(reference.offset + reference.length, reference.offset + reference.length + 1) !== ' ')
    .map((reference) => reference.offset + reference.length)
  let seedText = text
  for (const offset of [...paddingOffsets].sort((a, b) => b - a)) {
    seedText = seedText.slice(0, offset) + ' ' + seedText.slice(offset)
  }
  return {
    references,
    seedText,
    paddingOffsets,
    seedOffset: (reference) => reference.offset + paddingOffsets.filter((offset) => offset <= reference.offset).length,
    needsPadding: (reference) => paddingOffsets.includes(reference.offset + reference.length),
  }
}

function canRestoreSnapshot(
  snapshot: DraftSnapshot,
  actions: ComposerActionsFace | undefined,
  input: SessionInputFace | undefined,
  triggers: InputTriggersFace | undefined,
  restoreCommand: boolean,
  requireDraftWriter = true,
): boolean {
  if (requireDraftWriter && input === undefined && typeof actions?.setDraft !== 'function') return false
  if (snapshot.references.length > 0 && input === undefined) return false
  if (restoreCommand && snapshot.command !== undefined && (input === undefined || triggers === undefined)) return false
  const plan = planReferenceInsertion(snapshot.text, snapshot.references)
  return plan !== undefined && (plan.paddingOffsets.length === 0 || typeof actions?.insertText === 'function')
}

function useDraftListVersion(sessionId: string | undefined): void {
  const [, setVersion] = React.useState(0)
  React.useLayoutEffect(() => {
    if (sessionId === undefined) return undefined
    return subscribeDraftList(sessionId, () => { setVersion((version: number) => version + 1) })
  }, [sessionId])
}

function setNativeDraft(actions: ComposerActionsFace | undefined, input: SessionInputFace | undefined, text: string): void {
  if (input !== undefined) input.setDraft(text)
  else actions?.setDraft?.(text)
}

/** Restore structured references through the public session input verbs. */
function restoreSnapshot(
  sessionId: string,
  activeId: string,
  snapshot: DraftSnapshot,
  actions: ComposerActionsFace | undefined,
  input: SessionInputFace | undefined,
  triggers: InputTriggersFace | undefined,
  t: TFn,
  abortPrevious: () => AbortController,
  restoreCommand: boolean,
  notifyFailure = true,
): boolean {
  if (!canRestoreSnapshot(snapshot, actions, input, triggers, restoreCommand)) return false
  const plan = planReferenceInsertion(snapshot.text, snapshot.references)!
  setNativeDraft(actions, input, plan.seedText)
  if (input !== undefined) {
    for (const reference of [...plan.references].reverse()) {
      const start = plan.seedOffset(reference)
      const current = input.state.getSnapshot()
      if (!input.insertReference(reference, { start, end: start + reference.length, draftRev: current.draftRev })) {
        input.setDraft(snapshot.text)
        if (notifyFailure) input.notify('error', t('draftRestoreFailed'))
        return false
      }
      if (plan.needsPadding(reference)) {
        const afterInsert = input.state.getSnapshot()
        const removed = actions?.insertText?.('', {
          start: start + 1, end: start + 2, draftRev: afterInsert.draftRev,
        })
        if (removed !== true) {
          input.setDraft(snapshot.text)
          if (notifyFailure) input.notify('error', t('draftRestoreFailed'))
          return false
        }
      }
    }
  }

  if (restoreCommand && snapshot.command !== undefined && input !== undefined) {
    if (triggers === undefined) return false
    const token = snapshot.command.token.trimEnd()
    const expectedRevision = input.state.getSnapshot().draftRev
    const controller = abortPrevious()
    void triggers.resolveClaim(token, controller.signal).then((claim) => {
      if (controller.signal.aborted || draftListFor(sessionId).activeId !== activeId) return
      const current = input.state.getSnapshot()
      if (claim === undefined || current.draftRev !== expectedRevision || current.phase !== 'plain'
        || !input.beginCommand(claim, { start: 0, end: token.length, draftRev: expectedRevision })) {
        input.notify('error', t('draftRestoreFailed'))
      }
    }).catch(() => {
      if (!controller.signal.aborted) input.notify('error', t('draftRestoreFailed'))
    })
  }
  input?.focus()
  return true
}

function actionButton(label: string, title: string, disabled: boolean, onClick: () => void): React.ReactElement {
  return React.createElement('button', {
    type: 'button', className: 'dsep-draft-action', disabled, title, 'aria-label': label,
    onMouseDown: (event: { preventDefault(): void }) => { event.preventDefault() },
    onClick,
  }, label)
}

export function DraftListPanel(props: DraftListPanelProps): React.ReactElement | null {
  const { multiDraftsEnabled } = useModeState()
  return multiDraftsEnabled ? React.createElement(EnabledDraftListPanel, props) : null
}

function EnabledDraftListPanel(props: DraftListPanelProps): React.ReactElement | null {
  const { sessionId, useInput, inputActions, sessionInput, inputTriggers, t } = props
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
  const restoreController = React.useRef<AbortController | null>(null)
  const abortPrevious = React.useCallback(() => {
    restoreController.current?.abort()
    const controller = new AbortController()
    restoreController.current = controller
    return controller
  }, [])
  React.useLayoutEffect(() => () => { restoreController.current?.abort() }, [sessionId])

  const state = sessionId === undefined ? EMPTY_LIST : draftListFor(sessionId)
  const hasPendingSend = state.pendingSend !== null
  const pendingSnapshot = hasPendingSend
    ? state.items.find((item) => item.id === state.pendingSend?.draftId)?.snapshot
    : undefined
  const draft = hasPendingSend ? pendingSnapshot?.text ?? '' : liveDraft
  const liveSnapshot = snapshotOf(draft, occurrences, claim)
  const storedActive = state.items.find((item) => item.id === state.activeId)?.snapshot
  const retainedCommand = !hasPendingSend && liveSnapshot.command === undefined
    && storedActive?.command !== undefined && draft.startsWith(storedActive.command.token)
    ? storedActive.command
    : undefined
  const retainedReferences = !hasPendingSend && liveSnapshot.references.length === 0
    && storedActive !== undefined && storedActive.references.length > 0 && draft === storedActive.text
    ? storedActive.references
    : undefined
  const current = hasPendingSend && pendingSnapshot !== undefined
    ? pendingSnapshot
    : {
      ...liveSnapshot,
      references: retainedReferences ?? liveSnapshot.references,
      ...(retainedCommand === undefined ? {} : { command: retainedCommand }),
    }
  const attachmentsPresent = attachments.length > 0
  const phaseCanReplace = phase === 'plain' || phase === 'claimed'

  const restoreTransition = (
    target: DraftSnapshot,
    prior: DraftSnapshot,
    restoreCommand: boolean,
    targetActiveId = state.activeId,
  ): boolean => {
    if (!canRestoreSnapshot(target, inputActions, sessionInput, inputTriggers, restoreCommand)) {
      sessionInput?.notify('error', t('draftRestoreFailed'))
      return false
    }
    if (restoreSnapshot(sessionId!, targetActiveId, target, inputActions, sessionInput,
      inputTriggers, t, abortPrevious, restoreCommand)) return true
    restoreSnapshot(sessionId!, state.activeId, prior, inputActions, sessionInput,
      inputTriggers, t, abortPrevious, true, false)
    return false
  }

  React.useLayoutEffect(() => {
    if (sessionId === undefined || typeof useInput !== 'function') return
    const settlement = observeDraftSend(sessionId, phase ?? '', liveDraft)
    if (settlement?.accepted === true && settlement.nextSnapshot !== undefined) {
      const activeId = draftListFor(sessionId).activeId
      const canRestore = canRestoreSnapshot(settlement.nextSnapshot, inputActions, sessionInput, inputTriggers, true)
      const restored = canRestore && restoreSnapshot(sessionId, activeId, settlement.nextSnapshot,
        inputActions, sessionInput, inputTriggers, t, abortPrevious, true)
      if (!restored) {
        if (!canRestore) sessionInput?.notify('error', t('draftRestoreFailed'))
        setNativeDraft(inputActions, sessionInput, settlement.nextSnapshot.text)
      }
      return
    }
    if (draftListFor(sessionId).pendingSend !== null) return
    saveActiveDraft(sessionId, current)
  }, [sessionId, useInput, phase, draft, liveDraft, occurrences, claim,
    inputActions, sessionInput, inputTriggers, t, abortPrevious])

  if (sessionId === undefined || typeof useInput !== 'function') return null

  const load = (id: string): void => {
    if (!phaseCanReplace || attachmentsPresent || id === state.activeId) return
    const target = state.items.find((item) => item.id === id)
    if (target === undefined || !canRestoreSnapshot(target.snapshot, inputActions, sessionInput, inputTriggers, true)) return
    const snapshot = prepareDraftSelection(sessionId, id, current)
    if (snapshot === undefined || !restoreTransition(snapshot, current, true, id)) return
    if (!activateDraft(sessionId, id)) restoreSnapshot(sessionId, state.activeId, current,
      inputActions, sessionInput, inputTriggers, t, abortPrevious, true, false)
  }

  const insert = (id: string): void => {
    if (phase !== 'plain' || typeof inputActions?.captureInsertion !== 'function'
      || typeof inputActions.insertText !== 'function') return
    const snapshot = insertDraftSnapshot(sessionId, id)
    if (snapshot === undefined || !canRestoreSnapshot(snapshot, inputActions, sessionInput, undefined, false, false)) return
    const plan = planReferenceInsertion(snapshot.text, snapshot.references)!
    const span = inputActions.captureInsertion()
    if (!inputActions.insertText(plan.seedText, span)) return
    if (plan.references.length === 0 || sessionInput === undefined) return
    for (const reference of [...plan.references].reverse()) {
      const start = span.start + plan.seedOffset(reference)
      const now = sessionInput.state.getSnapshot()
      if (!sessionInput.insertReference(reference, { start, end: start + reference.length, draftRev: now.draftRev })) {
        sessionInput.notify('error', t('draftRestoreFailed'))
        return
      }
      if (plan.needsPadding(reference)) {
        const afterInsert = sessionInput.state.getSnapshot()
        const removed = inputActions.insertText('', { start: start + 1, end: start + 2, draftRev: afterInsert.draftRev })
        if (!removed) {
          sessionInput.notify('error', t('draftRestoreFailed'))
          return
        }
      }
    }
  }

  const send = (id: string): void => {
    if (!phaseCanReplace || attachmentsPresent) return
    const snapshot = prepareDraftSend(sessionId, id, current)
    if (snapshot === undefined) return
    if (!restoreTransition(snapshot, current, false)) return
    if (!beginDraftSend(sessionId, id, snapshot)) {
      restoreSnapshot(sessionId, state.activeId, current, inputActions, sessionInput,
        inputTriggers, t, abortPrevious, true, false)
      return
    }

    const submit = (): void => {
      if (sessionInput !== undefined) sessionInput.submit('queue', 'click')
      else inputActions?.submit?.()
      const afterSubmit = sessionInput?.state.getSnapshot()
      if (afterSubmit !== undefined) {
        if (afterSubmit.phase === 'adjudicating' || afterSubmit.phase === 'submitting' || afterSubmit.phase === 'sending') {
          markDraftSendBusy(sessionId, id)
        } else {
          cancelDraftSend(sessionId, id)
        }
      }
    }

    if (snapshot.command !== undefined) {
      if (sessionInput === undefined || inputTriggers === undefined) {
        cancelDraftSend(sessionId, id)
        return
      }
      const controller = abortPrevious()
      const expected = sessionInput.state.getSnapshot()
      const token = snapshot.command.token.trimEnd()
      if (expected.phase === 'claimed' && expected.claim?.token.trimEnd() === token) {
        submit()
        return
      }
      if (expected.phase !== 'plain') {
        cancelDraftSend(sessionId, id)
        return
      }
      void inputTriggers.resolveClaim(token, controller.signal).then((resolved) => {
        const latest = sessionInput.state.getSnapshot()
        const pending = draftListFor(sessionId).pendingSend
        if (controller.signal.aborted) {
          cancelDraftSend(sessionId, id)
          return
        }
        if (pending?.draftId !== id || draftListFor(sessionId).activeId !== id
          || latest.draft !== snapshot.text || latest.draftRev !== expected.draftRev || latest.phase !== 'plain') {
          cancelDraftSend(sessionId, id)
          return
        }
        if (resolved === undefined || !sessionInput.beginCommand(resolved, {
          start: 0, end: token.length, draftRev: expected.draftRev,
        })) {
          cancelDraftSend(sessionId, id)
          sessionInput.notify('error', t('draftRestoreFailed'))
          return
        }
        submit()
      }).catch(() => {
        cancelDraftSend(sessionId, id)
        if (!controller.signal.aborted) sessionInput.notify('error', t('draftRestoreFailed'))
      })
      return
    }
    submit()
  }

  const remove = (id: string): void => {
    if (!phaseCanReplace || (attachmentsPresent && id === state.activeId)) return
    const plan = prepareDraftRemoval(sessionId, id)
    if (plan === undefined) return
    if (plan.nextSnapshot !== undefined
      && !restoreTransition(plan.nextSnapshot, current, true, plan.next.activeId)) return
    if (!commitDraftRemoval(sessionId, plan) && plan.nextSnapshot !== undefined) {
      restoreSnapshot(sessionId, state.activeId, current, inputActions, sessionInput,
        inputTriggers, t, abortPrevious, true, false)
    }
  }

  return React.createElement('section', { className: 'dsep-drafts', 'aria-label': t('draftListTitle') },
    React.createElement('div', { className: 'dsep-drafts-head' },
      React.createElement('span', { className: 'dsep-drafts-title' }, t('draftListTitle'))),
    React.createElement('ul', { className: 'dsep-drafts-list' },
      ...state.items.map((item, index) => {
        const active = item.id === state.activeId
        const empty = item.snapshot.text.trim() === ''
        const title = empty ? t('draftEmpty') : item.snapshot.text
        const busy = !phaseCanReplace || state.pendingSend !== null
        const canLoad = !active && !busy && !attachmentsPresent
          && canRestoreSnapshot(item.snapshot, inputActions, sessionInput, inputTriggers, true)
        const canInsert = !empty && phase === 'plain' && state.pendingSend === null
          && typeof inputActions?.captureInsertion === 'function'
          && typeof inputActions.insertText === 'function'
          && (item.snapshot.references.length === 0 || sessionInput !== undefined)
        const canSend = !empty && !busy && !attachmentsPresent
          && (item.snapshot.command === undefined || (sessionInput !== undefined && inputTriggers !== undefined))
          && canRestoreSnapshot(item.snapshot, inputActions, sessionInput, inputTriggers, false)
          && (typeof sessionInput?.submit === 'function' || typeof inputActions?.submit === 'function')
        const activeIndex = active ? index : -1
        const replacement = active ? state.items[activeIndex + 1] ?? state.items[activeIndex - 1] : undefined
        const canDelete = !busy && !(attachmentsPresent && active) && state.items.length > 1
          && (!active || (replacement !== undefined
            && canRestoreSnapshot(replacement.snapshot, inputActions, sessionInput, inputTriggers, true)))
        return React.createElement('li', {
          key: item.id, className: 'dsep-draft-row', 'data-active': active ? 'true' : 'false',
          'data-empty': empty ? 'true' : 'false',
        },
        React.createElement('div', { className: 'dsep-draft-preview' },
          React.createElement('span', { className: 'dsep-draft-index' }, String(index + 1)),
          React.createElement('span', { className: 'dsep-draft-text', title }, title),
          active ? React.createElement('span', { className: 'dsep-draft-active' }, t('draftActive')) : null),
        React.createElement('div', { className: 'dsep-draft-actions' },
          actionButton(t('draftLoad'), t('draftLoad'), !canLoad, () => { load(item.id) }),
          actionButton(t('draftInsert'), t('draftInsert'), !canInsert, () => { insert(item.id) }),
          actionButton(t('draftSend'), t('draftSend'), !canSend, () => { send(item.id) }),
          actionButton(t('draftDelete'), t('draftDelete'), !canDelete, () => { remove(item.id) })))
      })))
}
