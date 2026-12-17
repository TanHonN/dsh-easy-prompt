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
import { refineAndSendEnabled } from './mode-state.js'
import { clear, nativeQuestionsAvailable, notify, recordRefineSuccess, storeFor, type DraftBaseline, type InputActionsFace, type SendIntent } from './store.js'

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

/** End the refine as failed. The draft is untouched; `backup` keeps the request's draft for Retry. */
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

/**
 * A detached session has no mounted component to apply its completed send. Resolve the original
 * session's action face through the baseline's weak owner reference, then require its text revision
 * to remain unchanged. The public face cannot read detached attachments, so submit intentionally
 * uses that Session's current attachment list and normal queue behavior.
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
  if (baseline === null) {
    intent.eligible = false
    return
  }
  const actions = baseline.owner?.deref()
  if (actions === undefined) {
    intent.eligible = false
    return
  }
  const revision = actions.captureInsertion?.().draftRev
  if (revision === undefined || baseline.revision !== revision) {
    intent.eligible = false
    return
  }

  const enhanced = state.enhanced
  intent.eligible = false
  state.phase = 'done'
  state.baseline = null
  state.sendIntent = null
  state.error = null
  actions.setDraft(enhanced)
  notify(sessionId)
  // The action is session-scoped. The host queues it in that same Session, or ignores it if disposed.
  actions.submit?.()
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
export function draftBaseline(text: string, revision: number | undefined, attachmentIds: readonly string[], actions: InputActionsFace | null): DraftBaseline {
  return { text, revision, attachmentIds: [...attachmentIds], owner: revision !== undefined && actions !== null ? new WeakRef(actions) : undefined }
}

/** A recreated shell has a new revision counter, so compare its restored text. */
export function draftMatches(baseline: DraftBaseline | null, text: string, revision: number | undefined, attachmentIds: readonly string[], actions: InputActionsFace | null): boolean {
  return baseline !== null && baseline.text === text
    && baseline.attachmentIds.length === attachmentIds.length
    && baseline.attachmentIds.every((id, index) => id === attachmentIds[index])
    && (baseline.owner?.deref() !== actions || baseline.revision === revision)
}

/** Apply through the committed composer only. A click explicitly permits replacing an edited draft. */
export function applyRefine(sessionId: string, text: string, revision: number | undefined, actions: InputActionsFace, explicit = false): boolean {
  const state = storeFor(sessionId)
  if (state.phase !== 'pending' || state.actions !== actions) return false
  const liveRevision = actions.captureInsertion?.().draftRev
  if (revision !== undefined && liveRevision !== undefined && revision !== liveRevision) return false
  const unchanged = draftMatches(state.baseline, text, revision, state.attachmentIds, actions)
  if (!unchanged && !explicit) return false
  state.phase = 'done'
  state.baseline = null
  state.sendIntent = null
  actions.setDraft(state.enhanced)
  notify(sessionId)
  return true
}

/** How a refine relates to the ones before it. */
export interface RefineOptions {
  /** A one-shot send authorization from the plane, never inherited by Retry or Iterate. */
  sendIntent?: SendIntent
  /** The mode to ask for; omitted or null leaves it to the settings page. */
  mode?: Mode | null
  /**
   * Keep the Iterate trail: true when the refine redoes or builds on the current one (Retry,
   * Iterate). A refine started from the star begins a new trail.
   */
  keepTrail?: boolean
}

/**
 * Send one draft to the host and hold the result for the mounted composer.
 *
 * Shared by the composer button, Iterate and both Retries, so all follow the same state
 * transitions: busy -> pending (result ready to apply) or busy -> error (draft untouched).
 * A slash-command draft with no body is ignored.
 *
 * @param sessionId - the session whose composer is rewritten.
 * @param text - the draft to enhance; becomes the Revert target.
 * @param baseline - composer draft that may be replaced automatically.
 * @param t - localized copy lookup for failure messages.
 * @param options - the mode to ask for, and whether the Iterate trail stays.
 */
export function runImprove(sessionId: string, text: string, baseline: DraftBaseline | null, t: TFn, options: RefineOptions = {}): void {
  if (splitCommand(text).body === '') return
  const mode = options.mode ?? null
  const current = storeFor(sessionId)
  const controller = new AbortController()
  current.controller = controller
  current.phase = 'busy'
  current.error = null
  current.backup = text
  current.baseline = baseline
  current.sendIntent = options.sendIntent ?? null
  current.mode = mode
  if (options.keepTrail !== true) current.trail = []
  current.meta = null
  current.enhanced = ''
  // A new refine gets its own success bubble.
  current.doneBubbleOwner = null
  notify(sessionId)

  // The attachments in the composer now: they stay there whatever the refine does.
  const attachmentIds = current.attachmentIds
  const serialize = current.serialize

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
    // Without a mode the host reads it from the plugin settings page.
    await send(sessionId, controller, {
      sessionId,
      text,
      ...(mode !== null ? { mode } : {}),
      ...(attachments.length > 0 ? { attachments } : {}),
      ...(nativeQuestionsAvailable() ? { nativeQuestions: true, ...(current.sendIntent?.eligible === true ? { sendAfterRefine: true } : {}) } : {}),
    }, t)
  })()
}

/**
 * Redo the current refine (the capsule's Retry, the failure bubble's Retry): from the text it
 * started from, in the mode it asked for, keeping the Iterate trail. After an Iterate that text is
 * the previous refined version, so Retry regenerates the step Revert would undo (user decision).
 */
export function retryRefine(sessionId: string, t: TFn, baseline?: DraftBaseline): void {
  const current = storeFor(sessionId)
  // The failure bubble retries the old request, so an edit made after that request is still a conflict.
  runImprove(sessionId, current.backup, baseline ?? current.baseline, t, { mode: current.mode, keepTrail: true })
}

/**
 * Marks a refine Revert stepped back to: its success bubble was shown when it was made, so the
 * status bar treats it as claimed and does not show it again.
 */
const RESTORED_BUBBLE_OWNER = Object.freeze({})

/**
 * Whether the session's last refine was an Iterate (or its Retry) that failed or was cancelled.
 * The composer still holds the refined version it started from, so that version keeps its
 * Revert | Retry | Iterate capsule rather than losing the trail.
 */
export function failedIterate(sessionId: string): boolean {
  const current = storeFor(sessionId)
  const top = current.trail.at(-1)
  return current.phase === 'error' && top !== undefined && current.backup === top.enhanced
}

/** Make the newest trail version the current refine again (its bubble already shown). */
function restoreVersion(sessionId: string): string | null {
  const current = storeFor(sessionId)
  const previous = current.trail.at(-1)
  if (previous === undefined) return null
  current.trail = current.trail.slice(0, -1)
  current.backup = previous.backup
  current.enhanced = previous.enhanced
  current.meta = previous.meta
  current.mode = previous.mode
  current.baseline = null
  current.phase = 'done'
  current.error = null
  current.controller = null
  current.doneBubbleOwner = RESTORED_BUBBLE_OWNER
  notify(sessionId)
  return previous.enhanced
}

/**
 * The failure bubble timed out: a failed Iterate falls back to the version it started from (still
 * in the composer, with its capsule); any other failure resets the session.
 */
export function expireFailure(sessionId: string): void {
  if (failedIterate(sessionId)) restoreVersion(sessionId)
  else clear(sessionId)
}

/**
 * Refine the refined prompt again, in the mode that made it, so iterating stays consistent (user
 * decision). The current version joins the trail Revert steps back through. After a failed Iterate
 * it tries that Iterate again.
 */
export function iterateRefine(sessionId: string, baseline: DraftBaseline, t: TFn): void {
  if (failedIterate(sessionId)) {
    retryRefine(sessionId, t, baseline)
    return
  }
  const current = storeFor(sessionId)
  if (current.phase !== 'done' || current.enhanced === '') return
  const made = current.meta?.mode
  // The mode the host reports it used; an older host's reply without one falls back to the mode asked for.
  const mode = isOneOf(made, MODE_VALUES) ? made : current.mode
  const version = { backup: current.backup, enhanced: current.enhanced, meta: current.meta, mode: current.mode }
  current.trail = [...current.trail, version]
  runImprove(sessionId, version.enhanced, baseline, t, { mode, keepTrail: true })
}

/**
 * The capsule's Revert: step back one version (user decision). After an Iterate that is the
 * refined prompt it built on, with its own Revert, Retry and Iterate; otherwise the original
 * draft, and the star returns. After a failed Iterate the composer already shows the version it
 * started from, so Revert steps back from that one.
 */
export function revertRefine(sessionId: string, actions: InputActionsFace | null): void {
  if (failedIterate(sessionId)) restoreVersion(sessionId)
  const current = storeFor(sessionId)
  if (current.trail.length > 0) {
    const text = restoreVersion(sessionId)
    if (actions !== null && text !== null) actions.setDraft(text)
    return
  }
  const backup = current.backup
  clear(sessionId)
  if (actions !== null) actions.setDraft(backup)
}

/** Abort the session's running request and show the cancelled failure bubble. */
export function cancelRefine(sessionId: string, t: TFn): void {
  const current = storeFor(sessionId)
  if (current.controller !== null) {
    current.controller.abort()
    fail(sessionId, t('err_ABORTED'))
  }
}
