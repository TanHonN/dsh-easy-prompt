/**
 * The refine flow, as store transitions. A draft goes to the host; the reply either rewrites
 * the composer or fails. While DSH's native card collects answers, the request stays in flight.
 * The composer button and the status bubble both drive refines through these functions.
 *
 * @module dsh-easy-prompt/client/refine
 */

import { splitCommand } from '../command.js'
import type { TFn } from './locales.js'
import { isAbort, postImprove, type ApiResponse } from './api.js'
import { MODE_VALUES, isOneOf, type Mode } from '../settings-fields.js'
import { readNativeSnapshot } from './draft-editor.js'
import { draftSelectionVersion } from './drafts.js'
import { refineAndSendEnabled } from './mode-state.js'
import { nativeQuestionsAvailable, notify, recordRefineSuccess, refineSendAuthorizationRevision, storeFor, type DraftBaseline, type InputActionsFace,
  type RefineDraft, type RefineInputSource, type SendIntent, type SessionState } from './store.js'

/**
 * Localized copy for a failure reply: the copy for its code, else the host's own message,
 * else the generic failure.
 */
export function failureText(data: ApiResponse, t: TFn): string {
  const key = 'err_' + (typeof data.code === 'string' ? data.code : 'UNKNOWN')
  const localized = t(key)
  if (localized !== key) return localized
  return typeof data.message === 'string' && data.message !== '' ? data.message : t('err_UNKNOWN')
}

/** Localized copy for a request that never got a reply. */
export function transportFailureText(error: unknown, t: TFn): string {
  return isAbort(error) ? t('err_ABORTED') : t('err_UPSTREAM')
}

/** End the refine as failed without changing the draft or discarding the inputs for Retry. */
function fail(sessionId: string, message: string): void {
  const latest = storeFor(sessionId)
  latest.phase = 'error'
  latest.sendIntent = null
  latest.error = message
  latest.controller = null
  notify(sessionId)
}

/** Generated slashes and quoted blocks keep native composer behavior; do not auto-submit them. */
export function isPlainMessage(text: string): boolean {
  const trimmed = text.trimStart()
  return trimmed !== '' && !trimmed.startsWith('/') && !/^[ \t]*>/mu.test(text)
}

/** Inline native quotes need not start a Markdown line; use the editor's semantic document. */
export function hasNoNativeQuotes(source: RefineInputSource | undefined, actions: InputActionsFace | null, text: string): boolean {
  const native = readNativeSnapshot(source)
  if (native !== undefined) {
    return native.text === text && (native.quotes === undefined || (Array.isArray(native.quotes) && native.quotes.length === 0))
  }
  // On hosts that can insert a quote, an unreadable document cannot establish that it is plain.
  return typeof source?.insertQuote !== 'function' && typeof actions?.insertQuote !== 'function'
}

/** Finish a single write, whether the original composer is mounted or detached. */
function writeResult(sessionId: string, state: SessionState, actions: InputActionsFace): void {
  const text = state.enhanced
  const report = state.meta?.mode
  const mode = isOneOf(report, MODE_VALUES) ? report : state.attempt?.mode ?? null
  state.phase = 'done'
  state.baseline = null
  state.sendIntent = null
  state.error = null
  actions.setDraft(text)
  state.lastApplied = { text, mode }
  notify(sessionId)
}

/**
 * Read the original native Session input, never the selected Session or the last UI render.
 * If its snapshot is unavailable, keep the result pending for the mounted composer.
 */
function submitDetachedResult(sessionId: string): void {
  const state = storeFor(sessionId)
  const intent = state.sendIntent
  const baseline = state.baseline
  if (state.phase !== 'pending' || state.actions !== null || intent === null || !intent.eligible || intent.waitForMountedComposer === true) return
  if (!refineAndSendEnabled()) {
    intent.eligible = false
    return
  }
  if (!isPlainMessage(state.enhanced)) {
    intent.eligible = false
    return
  }
  const actions = baseline?.owner?.deref()
  const source = intent.source?.deref()
  if (baseline === null || actions === undefined || source === undefined || !matchesLiveSendDraft(sessionId, baseline, source, actions)) {
    intent.eligible = false
    return
  }
  const enhanced = state.enhanced
  const authorization = refineSendAuthorizationRevision()
  intent.eligible = false
  writeResult(sessionId, state, actions)
  // Native writes can publish synchronously. Verify the result and the same attachments just
  // before the Session-scoped submit, which lets DSH choose queueing and admission as usual.
  const revision = actions.captureInsertion?.().draftRev
  if (revision !== undefined && matchesLiveSendDraft(sessionId, { ...baseline, text: enhanced, revision }, source, actions)
    && authorization === refineSendAuthorizationRevision()) {
    actions.submit?.()
  }
}

/** Store the result of `/improve` or report its failure. */
function settle(sessionId: string, data: ApiResponse, t: TFn): void {
  if (data.ok === true && typeof data.text === 'string' && data.text !== '') {
    const latest = storeFor(sessionId)
    latest.enhanced = data.text
    latest.meta = data.meta !== undefined ? data.meta : null
    if (data.meta?.nativeQuestionShown === true && latest.sendIntent !== null) {
      latest.sendIntent.waitForMountedComposer = true
    }
    latest.phase = 'pending'
    latest.controller = null
    recordRefineSuccess(sessionId)
    notify(sessionId)
    submitDetachedResult(sessionId)
    return
  }
  fail(sessionId, failureText(data, t))
}

/** Settle only the current request, including when a transport replies after cancellation. */
async function send(sessionId: string, controller: AbortController, body: object, t: TFn): Promise<void> {
  try {
    const data = await postImprove(body, controller.signal)
    if (storeFor(sessionId).controller !== controller) return
    if (controller.signal.aborted) fail(sessionId, t('err_ABORTED'))
    else settle(sessionId, data, t)
  } catch (error) {
    if (storeFor(sessionId).controller === controller) fail(sessionId, transportFailureText(error, t))
  }
}

/** Save a comparison point without keeping a detached composer's actions alive. */
export function draftBaseline(sessionId: string, text: string, revision: number | undefined, attachmentIds: readonly string[], actions: InputActionsFace | null): DraftBaseline {
  return { text, revision, attachmentIds: [...attachmentIds], selectionVersion: draftSelectionVersion(sessionId),
    owner: revision !== undefined && actions !== null ? new WeakRef(actions) : undefined }
}

function sameDraftContent(expected: RefineDraft, actual: RefineDraft): boolean {
  return expected.text === actual.text && expected.attachmentIds.length === actual.attachmentIds.length
    && expected.attachmentIds.every((id, index) => id === actual.attachmentIds[index])
}

function nativeDraft(source: RefineInputSource | undefined): (RefineDraft & { phase: string; noReferences: boolean }) | undefined {
  try {
    const input = source?.state.getSnapshot()
    if (input !== undefined && typeof input.draft === 'string' && Array.isArray(input.attachmentIds)) {
      return { text: input.draft, revision: input.draftRev, attachmentIds: input.attachmentIds, phase: input.phase,
        noReferences: Array.isArray(input.occurrences) && input.occurrences.length === 0 }
    }
  } catch { /* A session that is being disposed may no longer expose its input. */ }
  return undefined
}

/** DSH freezes the editor during native submission, not while the agent is replying. */
export function isRefineInputLocked(phase: unknown): boolean {
  return phase === 'adjudicating' || phase === 'submitting' || phase === 'sending'
}

/** Prefer the live input over a rendered phase; use the latter only on hosts without the service. */
export function canRefineInput(source: RefineInputSource | undefined, frozen = false): boolean {
  if (source === undefined) return !frozen
  try {
    const phase = source.state.getSnapshot().phase
    return typeof phase === 'string' && !isRefineInputLocked(phase)
  } catch { return false }
}

/** Auto-send requires the same selection, a fresh plain draft with no native nodes, and the same shell revision. */
export function matchesLiveSendDraft(sessionId: string, expected: DraftBaseline, source: RefineInputSource, actions: InputActionsFace): boolean {
  const live = nativeDraft(source)
  return live?.phase === 'plain' && live.noReferences && expected.revision !== undefined
    && live.revision === expected.revision && expected.selectionVersion === draftSelectionVersion(sessionId)
    && sameDraftContent(expected, live)
    && actions.captureInsertion?.().draftRev === expected.revision
    && hasNoNativeQuotes(source, actions, live.text)
}

/** A recreated shell has a new revision counter, so compare its restored text. */
export function draftMatches(sessionId: string, baseline: DraftBaseline | null, text: string, revision: number | undefined, attachmentIds: readonly string[], actions: InputActionsFace | null): boolean {
  return baseline !== null && baseline.selectionVersion === draftSelectionVersion(sessionId)
    && sameDraftContent(baseline, { text, revision, attachmentIds })
    && (baseline.owner?.deref() !== actions || baseline.revision === revision)
}

/** Apply through the committed composer only. A click explicitly permits replacing an edited draft. */
export function applyRefine(sessionId: string, text: string, revision: number | undefined, actions: InputActionsFace, explicit = false): boolean {
  const state = storeFor(sessionId)
  if (state.phase !== 'pending' || state.actions !== actions) return false
  if (!canRefineInput(state.inputSource, state.mountedDraft?.frozen)) return false
  const liveRevision = actions.captureInsertion?.().draftRev
  if (revision !== undefined && liveRevision !== undefined && revision !== liveRevision) return false
  if (!explicit) {
    const live = state.inputSource === undefined ? state.mountedDraft : nativeDraft(state.inputSource)
    if (live == null || live.text !== text || live.revision !== revision
      || !draftMatches(sessionId, state.baseline, live.text, live.revision, live.attachmentIds, actions)) return false
  }
  writeResult(sessionId, state, actions)
  return true
}

/** Options for one request. */
export interface RefineOptions {
  /** A one-shot send authorization from the plane, never inherited by a retry. */
  sendIntent?: SendIntent
  /** The mode to ask for; omitted or null leaves it to the settings page. */
  mode?: Mode | null
  /** Edits requested for an already-refined draft. Not part of the draft body. */
  feedback?: string
  /** A retry's input must still match after asynchronous attachment serialization. */
  retryStillMatches?: () => boolean
}

/**
 * Send one draft to the host and hold the result for the mounted composer.
 *
 * Shared by the composer buttons, guided edits and failure Retry, so all follow the same state
 * transitions: busy -> pending (result ready to apply) or busy -> error (draft untouched).
 * A slash-command draft with no body is ignored.
 *
 * @param sessionId - the session whose composer is rewritten.
 * @param text - the draft to enhance, kept if the request needs a retry.
 * @param baseline - composer draft that may be replaced automatically.
 * @param t - localized copy lookup for failure messages.
 * @param options - the mode, optional feedback, or explicit send intent.
 */
export function runImprove(sessionId: string, text: string, baseline: DraftBaseline, t: TFn, options: RefineOptions = {}): void {
  if (splitCommand(text).body === '') return
  const mode = options.mode ?? null
  const feedback = options.feedback?.trim() ?? ''
  const current = storeFor(sessionId)
  if (!canRefineInput(current.inputSource, current.mountedDraft?.frozen)) return
  const origin = current.inputSource === undefined ? undefined : new WeakRef(current.inputSource)
  const serialize = current.serialize
  const controller = new AbortController()
  current.controller = controller
  current.phase = 'busy'
  current.error = null
  current.attempt = { text, feedback, mode, doneBubbleOwner: null }
  current.baseline = baseline
  current.sendIntent = feedback === '' ? options.sendIntent ?? null : null
  current.meta = null
  current.enhanced = ''
  notify(sessionId)

  // Use the same ordered attachment snapshot for the request and its write-back checks.
  const attachmentIds = baseline.attachmentIds

  void (async () => {
    let attachments: readonly unknown[] = []
    try {
      if (attachmentIds.length > 0 && serialize !== null) attachments = await serialize(attachmentIds)
    } catch {
      // Typically a file still uploading: refining without it would ignore what the user attached.
      if (current.controller === controller) fail(sessionId, controller.signal.aborted ? t('err_ABORTED') : t('err_ATTACHMENTS'))
      return
    }
    if (current.controller !== controller || controller.signal.aborted) return
    const source = current.inputSource ?? origin?.deref()
    if ((origin !== undefined && source === undefined) || !canRefineInput(source, current.mountedDraft?.frozen)) {
      fail(sessionId, t('err_INPUT_LOCKED'))
      return
    }
    if (options.retryStillMatches?.() === false) {
      fail(sessionId, t('retryDraftChanged'))
      return
    }
    // Without a mode the host reads it from the plugin settings page.
    await send(sessionId, controller, {
      sessionId,
      text,
      ...(feedback !== '' ? { feedback } : {}),
      ...(mode !== null ? { mode } : {}),
      ...(attachments.length > 0 ? { attachments } : {}),
      ...(nativeQuestionsAvailable() ? { nativeQuestions: true, ...(current.sendIntent?.eligible === true ? { sendAfterRefine: true } : {}) } : {}),
    }, t)
  })()
}

function mountedRetryDraft(current: SessionState): RefineDraft | undefined {
  if (current.actions === null) return undefined
  if (current.inputSource !== undefined) return nativeDraft(current.inputSource)
  const committed = current.mountedDraft
  const revision = current.actions.captureInsertion?.().draftRev
  if (committed === null || (revision !== undefined && revision !== committed.revision)) return undefined
  return committed
}

/** Retry the original inputs only after checking the current draft; never inherit auto-send. */
export function retryRefine(sessionId: string, t: TFn): void {
  const current = storeFor(sessionId)
  const attempt = current.attempt
  const original = current.baseline
  if (current.phase !== 'error' || attempt === null || original === null || current.actions === null) return
  if (!canRefineInput(current.inputSource, current.mountedDraft?.frozen)) return
  const live = mountedRetryDraft(current)
  if (live === undefined || live.text !== attempt.text || !sameDraftContent(original, live)) {
    fail(sessionId, t('retryDraftChanged'))
    return
  }
  // The user can return to the same inputs via a different editing revision or a remount.
  const baseline = draftBaseline(sessionId, live.text, live.revision, live.attachmentIds, current.actions)
  const originalSource = current.inputSource
  runImprove(sessionId, attempt.text, baseline, t, {
    mode: attempt.mode, feedback: attempt.feedback,
    retryStillMatches: () => {
      const latest = current.actions === null ? nativeDraft(originalSource) : mountedRetryDraft(current)
      return latest !== undefined && sameDraftContent(baseline, latest)
    },
  })
}

/** Abort the session's running request and show the cancelled failure bubble. */
export function cancelRefine(sessionId: string, t: TFn): void {
  const current = storeFor(sessionId)
  if (current.controller !== null) {
    current.controller.abort()
    fail(sessionId, t('err_ABORTED'))
  }
}
