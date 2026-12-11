/** The composer toolbar star and its draft/refinement actions. */
import React from 'react'
import { splitCommand } from '../command.js'
import type { TFn } from './locales.js'
import { useModeSlide, useModeState } from './mode.js'
import { SlideBar } from './mode-views.js'
import { claimOnboarding, dismissOnboarding } from './onboarding.js'
import { applyRefine, cancelRefine, draftBaseline, draftMatches, failedIterate, iterateRefine, retryRefine, revertRefine, runImprove } from './refine.js'
import { useComposerShortcut } from './shortcut.js'
import { clear, isVisibleRefineSession, refineNavigationRevision, storeFor, type AttachmentSerializer, type DraftBaseline, type InputActionsFace } from './store.js'
import { autoInspiration, clickInspiration, closeOnEdit, dismissInspiration, doubtInspiration, retireInspiration } from './inspiration.js'
import { INSPIRATION_RAYS } from './styles.js'
import { capsuleButton, keepComposerFocus, ModeIcon, SendIcon } from './ui-controls.js'
import { useSessionState } from './use-session-state.js'

/** Props the conversation renderer injects into a session-scoped slot entry. */
export interface SeatProps {
  sessionId?: string
  /** Snapshot selector hook over the Session input machine (current renderers). */
  useInput?: (selector: (state: unknown) => unknown) => unknown
  /** Stable public input actions for this session. */
  inputActions?: InputActionsFace
  /** Older-host fallback: a point-in-time input snapshot. */
  input?: { draft?: unknown; phase?: unknown }
  /** Serializes draft attachments; absent on hosts without the conversation service. */
  serializeAttachments?: AttachmentSerializer
  /**
   * Selector hook over the session's lifecycle (ui-session); absent on older hosts, where the
   * star cannot tell whether the agent is replying and prompts are only made on demand.
   */
  useSession?: (selector: (state: unknown) => unknown) => unknown
  t: TFn
}

/** Read the live draft, preferring the injected hook and falling back to a snapshot prop. */
function readDraft(props: SeatProps): string {
  if (typeof props.useInput === 'function') {
    const value = props.useInput((state: unknown) => {
      const s = state as { draft?: unknown } | null
      return s !== null && s !== undefined && typeof s.draft === 'string' ? s.draft : ''
    })
    if (typeof value === 'string') return value
  }
  const fallback = props.input !== undefined ? props.input.draft : undefined
  return typeof fallback === 'string' ? fallback : ''
}

/** Stable empty list: a selector must not return a fresh array on every read. */
const NO_ATTACHMENTS: readonly string[] = Object.freeze([])

/** Read the composer's ordered attachment ids (empty on hosts whose input state has none). */
function readAttachmentIds(props: SeatProps): readonly string[] {
  if (typeof props.useInput !== 'function') return NO_ATTACHMENTS
  const value = props.useInput((state: unknown) => {
    const ids = (state as { attachmentIds?: unknown } | null)?.attachmentIds
    return Array.isArray(ids) ? ids : NO_ATTACHMENTS
  })
  return Array.isArray(value) ? value as readonly string[] : NO_ATTACHMENTS
}

/**
 * The Inspiration rays the star wears on an empty composer, one arm per corner (styles.ts shows a short
 * dash of each as a ray, or a long one as an arm of the X while the prompts are open).
 */
function InspirationRays(): React.ReactElement {
  const { centre, tips, strokeWidth } = INSPIRATION_RAYS
  return React.createElement('svg', { className: 'dsep-rays', viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false' },
    ...tips.map(([x, y], index) => React.createElement('path', {
      key: index,
      className: 'dsep-ray',
      d: 'M' + String(centre) + ' ' + String(centre) + 'L' + String(x) + ' ' + String(y),
      fill: 'none', stroke: 'currentColor', strokeWidth: String(strokeWidth), strokeLinecap: 'round',
    })))
}

/** Native submit can run a leading slash command. Quoted and reference content may have editor semantics that a plain-text rewrite cannot preserve. */
function isPlainMessage(text: string): boolean {
  const trimmed = text.trimStart()
  return trimmed !== '' && !trimmed.startsWith('/') && !/^[ \t]*>/mu.test(text)
}

/** A result that was written and still needs confirmation from the mounted input snapshot. */
interface WrittenResult {
  draft: DraftBaseline
  navigationRevision: number
}

/** What the session's agent is doing, as far as inspiration prompts care. */
interface AgentActivity {
  /**
   * The agent is replying now, or a message just sent is on its way to it: there is no finished
   * reply to base inspiration on yet.
   */
  readonly running: boolean
  /** Nothing was ever sent in this session. */
  readonly blank: boolean
}

/** Without the lifecycle hook nothing is known, and the host decides (it refuses an empty session). */
const ACTIVITY_UNKNOWN: AgentActivity = Object.freeze({ running: false, blank: false })

/** Placement of a pending submission that becomes the next turn (not one queued behind or steering a running turn). */
const SUBMISSION_IN_TRANSCRIPT = 'transcript'

/**
 * A sent message the host accepted but whose turn has not been observed yet. The composer clears on
 * acceptance while `running` arrives later on a separate status stream; without this the star would
 * show the empty-composer (inspiration) state for that gap after every send (user bug report).
 */
function hasSubmissionInFlight(state: unknown): boolean {
  const pending = (state as { pendingSubmissions?: unknown } | null)?.pendingSubmissions
  return Array.isArray(pending) && pending.some((item: unknown) =>
    (item as { placement?: unknown } | null)?.placement === SUBMISSION_IN_TRANSCRIPT)
}

/** Read the agent's activity from the injected session hook (primitive selectors, so no new object per read). */
function readActivity(props: SeatProps): AgentActivity {
  if (typeof props.useSession !== 'function') return ACTIVITY_UNKNOWN
  const running = props.useSession((state: unknown) => (state as { running?: unknown } | null)?.running === true)
  const sending = props.useSession(hasSubmissionInFlight)
  const blank = props.useSession((state: unknown) => (state as { blank?: unknown } | null)?.blank === true)
  return { running: running === true || sending === true, blank: blank === true }
}

/**
 * Composer actions: the star rewrites, the plane rewrites and submits an ordinary message,
 * and either cancels while busy. While the composer
 * still holds the refined text it renders as the Revert | Retry capsule instead.
 *
 * On an empty composer a click opens the inspiration prompts instead (inspiration.ts), and a click
 * while they are open closes them. The mode glyph then wears the Inspiration rays, and while the
 * prompts are open it fades out and the rays close into an X (user decision). If the agent
 * has not finished a reply, the star opens an explanation instead of asking for prompts.
 */
export function ImproveButton(props: SeatProps): React.ReactElement | null {
  const t = props.t
  const sessionId = props.sessionId
  useSessionState(sessionId)
  const modeState = useModeState()
  const slide = useModeSlide()
  const draft = readDraft(props)
  const attachmentIds = readAttachmentIds(props)
  const rawRevision = props.useInput?.((input) => (input as { draftRev?: unknown } | null)?.draftRev)
  const revision = typeof rawRevision === 'number' ? rawRevision : undefined
  const inputPhase = props.useInput?.((input) => (input as { phase?: unknown } | null)?.phase) ?? props.input?.phase
  const hasNoReferences = props.useInput?.((input) => {
    const occurrences = (input as { occurrences?: unknown } | null)?.occurrences
    return Array.isArray(occurrences) && occurrences.length === 0
  }) === true
  const frozen = inputPhase === 'adjudicating' || inputPhase === 'submitting' || inputPhase === 'sending'
  // A leading slash token belongs to the harness; only the text after it is ours.
  // A command with no body therefore has nothing to enhance — but a command WITH a
  // body is exactly the case worth enhancing.
  const split = splitCommand(draft)
  const commandOnly = split.command !== '' && split.body === ''
  const blocked = split.body === ''
  const state = sessionId !== undefined ? storeFor(sessionId) : null
  const busy = state !== null && state.phase === 'busy'
  const activity = readActivity(props)
  // An empty composer (attachments do not count: a prompt only fills in the text): a click
  // works the inspiration prompts rather than a refine.
  const inspirationMode = !busy && draft.trim() === ''
  const actions = props.inputActions ?? null
  const pending = state?.phase === 'pending'
  const conflict = pending && !draftMatches(state.baseline, draft, revision, attachmentIds, actions)

  // Sibling slots can use the mounted composer for prompts and failure Retry. A
  // request that outlives this slot keeps its baseline, never these mutable input actions.
  React.useLayoutEffect(() => {
    if (state === null) return undefined
    state.actions = actions
    state.attachmentIds = attachmentIds
    state.serialize = props.serializeAttachments ?? null
    return () => {
      if (state.actions !== actions) return
      state.actions = null
      state.attachmentIds = NO_ATTACHMENTS
      state.serialize = null
    }
  }, [state, actions, attachmentIds, props.serializeAttachments])

  const written = React.useRef<WrittenResult | null>(null)
  const canSend = modeState.refineAndSend && inputPhase === 'plain' && hasNoReferences && isPlainMessage(draft)
    && revision !== undefined && typeof actions?.captureInsertion === 'function' && typeof actions.submit === 'function'
  React.useLayoutEffect(() => () => {
    written.current = null
    // The follow-up panel temporarily replaces the input for this same run.
    if (state?.sendIntent != null && state.baseline?.owner?.deref() === actions
      && (state.ask === null || sessionId === undefined || !isVisibleRefineSession(sessionId))) {
      state.sendIntent.eligible = false
    }
  }, [state, actions, sessionId])

  React.useLayoutEffect(() => {
    if (state === null || sessionId === undefined || actions === null) return
    const navigationRevision = refineNavigationRevision(sessionId)
    const applied = written.current
    written.current = null
    if (applied !== null && applied.navigationRevision === navigationRevision && canSend
      && state.phase === 'done' && state.actions === actions && applied.draft.owner?.deref() === actions
      && draftMatches(applied.draft, draft, revision, attachmentIds, actions)
      && actions.captureInsertion?.().draftRev === revision) {
      // Consume authorization before calling DSH. It owns admission, queueing and failure UI.
      actions.submit?.()
    }

    const intent = state.sendIntent
    if (intent !== null && (intent.navigationRevision !== navigationRevision || !canSend
      || state.baseline?.owner?.deref() !== actions || !draftMatches(state.baseline, draft, revision, attachmentIds, actions))) {
      intent.eligible = false
    }
    if (!pending || conflict || frozen) return
    const enhanced = state.enhanced
    const shouldSend = intent?.eligible === true && isPlainMessage(enhanced)
    if (applyRefine(sessionId, draft, revision, actions) && shouldSend && navigationRevision !== undefined) {
      const writtenRevision = actions.captureInsertion?.().draftRev
      if (writtenRevision !== undefined) {
        written.current = { draft: draftBaseline(enhanced, writtenRevision, attachmentIds, actions), navigationRevision }
      }
    }
  }, [state, sessionId, actions, pending, conflict, frozen, draft, revision, attachmentIds, canSend])

  // The star's click and configured shortcut share this action and its disabled check.
  // On an empty composer the star asks for inspiration prompts, which need a finished reply.
  const noReplyYet = activity.blank || activity.running
  const isDisabled = pending || (!busy && (actions === null || (!inspirationMode && blocked)))

  const sendDisabled = !modeState.refineAndSend || (!busy && (pending || !canSend))
  const onSend = (): void => {
    if (sendDisabled || sessionId === undefined || state === null) return
    if (state.phase === 'busy') {
      cancelRefine(sessionId, t)
      return
    }
    if (busy || actions?.captureInsertion?.().draftRev !== revision) return
    const navigationRevision = refineNavigationRevision(sessionId)
    if (navigationRevision === undefined) return
    dismissOnboarding()
    runImprove(sessionId, draft, draftBaseline(draft, revision, attachmentIds, actions), t, {
      sendIntent: { navigationRevision, eligible: true },
    })
  }

  const onClick = React.useCallback((event?: React.MouseEvent) => {
    // The click that ends a slide on the star only picked the mode.
    if (event !== undefined && slide.endsSlide(event)) return
    if (isDisabled) return
    dismissOnboarding()
    if (sessionId === undefined || actions === null) return
    if (storeFor(sessionId).phase === 'busy') {
      cancelRefine(sessionId, t)
      return
    }
    if (busy) return
    if (draft.trim() === '') {
      clickInspiration(sessionId, t, noReplyYet)
      return
    }
    runImprove(sessionId, draft, draftBaseline(draft, revision, attachmentIds, actions), t)
  }, [sessionId, actions, draft, revision, attachmentIds, t, slide.endsSlide, isDisabled, busy, noReplyYet])

  // The prompts belong to an empty composer: typing (or sending) closes them. Rechecked when the
  // popover opens too: a reply that lands after the user started typing must not leave it open.
  const inspirationOpen = state !== null && state.inspiration.open
  React.useEffect(() => { if (sessionId !== undefined) closeOnEdit(sessionId, draft) }, [sessionId, draft, inspirationOpen])

  // Back from another session: replies there went unseen, so the made prompts wait for the host
  // to confirm them. Declared before the auto-inspiration effect so it runs first on mount.
  React.useEffect(() => { if (sessionId !== undefined) doubtInspiration(sessionId) }, [sessionId])

  // The explanation is no longer relevant once the reply is ready. Close it before the
  // auto-inspiration effect, so the ordinary setting still controls automatic generation.
  React.useEffect(() => {
    if (sessionId !== undefined && !noReplyYet && storeFor(sessionId).inspiration.waitingForReply) dismissInspiration(sessionId)
  }, [sessionId, noReplyYet])

  // Auto-inspiration: whenever the session shows (it returns) and whenever the agent finishes a reply,
  // fetch that reply's prompts; the host made them already, or makes them once.
  const draftNow = React.useRef(draft)
  draftNow.current = draft
  const auto = modeState.autoInspiration && !activity.blank
  React.useEffect(() => {
    if (sessionId === undefined || !auto || activity.running) return
    void autoInspiration(sessionId, () => draftNow.current, t)
  }, [sessionId, auto, activity.running, t])
  // A message was sent and the agent is replying: the prompts belong to the reply before it.
  React.useEffect(() => { if (sessionId !== undefined && activity.running) retireInspiration(sessionId) }, [sessionId, activity.running])

  const action = busy
    ? t('buttonTitleBusy')
    : inspirationMode
      ? inspirationOpen ? t('inspirationCloseTitle') : noReplyYet ? t('inspirationWaitTitle') : t('inspirationTitle')
      : commandOnly ? t('commandOnlyTitle') : split.command !== '' ? t('buttonTitleCommand') : t('buttonTitle')
  const title = modeState.switchable ? action + '\n' + t('starDragHint') : action

  // Refined = the composer still holds exactly the text we wrote. Editing or sending
  // the draft changes it, which returns the chip to the star with no extra bookkeeping.
  // A failed Iterate leaves the version it started from in the composer: it keeps its capsule.
  const refined = state !== null && !busy && (
    (state.phase === 'done' && state.enhanced !== '' && draft === state.enhanced)
    || (sessionId !== undefined && failedIterate(sessionId) && draft === state.backup))

  // The first-use window explains the slide, so it opens only once the star is on screen and the
  // slide works.
  const starSwitchable = modeState.switchable && !refined && !pending
  React.useEffect(() => { if (starSwitchable) claimOnboarding() }, [starSwitchable])

  // Revert steps back one version: the refined prompt an Iterate built on, else the draft.
  const onRevert = React.useCallback(() => {
    if (sessionId === undefined) return
    revertRefine(sessionId, actions)
  }, [sessionId, actions])

  // Retry regenerates from the text the refine started from (the Revert target), not from
  // the current refined text, so repeated retries never compound rewrites.
  const onRetry = React.useCallback(() => {
    if (sessionId === undefined || actions === null) return
    retryRefine(sessionId, t, draftBaseline(draft, revision, attachmentIds, actions))
  }, [sessionId, actions, draft, revision, attachmentIds, t])

  // Iterate refines the refined text again, in the mode that made it; that is what compounds.
  const onIterate = React.useCallback(() => {
    if (sessionId === undefined || actions === null) return
    iterateRefine(sessionId, draftBaseline(draft, revision, attachmentIds, actions), t)
  }, [sessionId, actions, draft, revision, attachmentIds, t])

  // Shortcuts only follow the visible controls. For duplicate bindings entered outside the
  // settings panel, use the first matching action in the displayed order.
  const rootRef = React.useRef<HTMLDivElement | null>(null)
  const { refineShortcut, refineAndSendShortcut, revertShortcut, retryShortcut, iterateShortcut } = modeState
  useComposerShortcut(onClick, refineShortcut, !refined && !isDisabled, rootRef)
  useComposerShortcut(onSend, refineAndSendShortcut, !refined && !sendDisabled && refineAndSendShortcut !== refineShortcut, rootRef)
  const resultActionsVisible = refined && !conflict
  useComposerShortcut(onRevert, revertShortcut, resultActionsVisible, rootRef)
  useComposerShortcut(onRetry, retryShortcut, resultActionsVisible && retryShortcut !== revertShortcut, rootRef)
  useComposerShortcut(onIterate, iterateShortcut,
    resultActionsVisible && iterateShortcut !== revertShortcut && iterateShortcut !== retryShortcut, rootRef)

  if (conflict && sessionId !== undefined) {
    return React.createElement('div', { className: 'dsep-root', role: 'group', 'aria-label': t('pendingResult') },
      capsuleButton('dsep-apply', 'apply', t('applyResultHint'), t('applyResult'), () => {
        if (actions !== null && !frozen) applyRefine(sessionId, draft, revision, actions, true)
      }, actions === null || frozen),
      React.createElement('span', { className: 'dsep-divider', 'aria-hidden': 'true' }),
      capsuleButton('dsep-revert', 'close', t('discardResultHint'), t('discardResult'), () => {
        if (storeFor(sessionId).phase === 'pending') clear(sessionId)
      }),
    )
  }

  if (refined) {
    // After a refine the button itself becomes the Revert | Retry | Iterate capsule: the same
    // plate, three segments split by hairline dividers (user decision: a third segment, not a menu).
    return React.createElement('div', { ref: rootRef, className: 'dsep-root', 'data-refined': 'true', role: 'group' },
      capsuleButton('dsep-revert', 'revert', t('revertTitle'), t('revert'), onRevert),
      React.createElement('span', { className: 'dsep-divider', 'aria-hidden': 'true' }),
      capsuleButton('dsep-retry', 'retry', t('retryTitle'), t('retry'), onRetry),
      React.createElement('span', { className: 'dsep-divider', 'aria-hidden': 'true' }),
      capsuleButton('dsep-iterate', 'iterate', t('iterateTitle'), t('iterate'), onIterate),
    )
  }

  // A click improves (or cancels while busy). Holding the star, or sliding it sideways, opens the
  // mode bar instead (see mode.ts); the glyph shows the active mode. The pointer handlers sit on the
  // capsule around the button, which then keeps the pointer for the rest of the slide.
  return React.createElement('div', {
    ref: rootRef,
    className: 'dsep-root',
    'data-busy': busy ? 'true' : 'false',
    'data-mode': modeState.mode,
    'data-split': modeState.refineAndSend ? 'true' : undefined,
    'data-send-busy': busy && state?.sendIntent?.eligible === true ? 'true' : undefined,
    // The waiting explanation uses the same close glyph as the prompts.
    'data-inspiration': inspirationMode && !isDisabled ? (inspirationOpen ? 'open' : noReplyYet ? undefined : 'ready') : undefined,
    // A draft the star can act on: its rim turns blue, so it reads as active in its other role
    // (refine rather than inspiration prompts; user decision). Not while it is disabled.
    'data-armed': !inspirationMode && !isDisabled ? 'true' : undefined,
    ...slide.handlers,
    onPointerDown: (event: React.PointerEvent<HTMLElement>): void => {
      const target = event.target as Element | undefined
      if (!busy && !target?.closest?.('.dsep-send')) slide.handlers.onPointerDown(event)
    },
  },
  React.createElement('button', {
    type: 'button',
    className: 'dsep-btn',
    onMouseDown: keepComposerFocus,
    disabled: isDisabled,
    'aria-label': busy ? t('buttonTitleBusy') : inspirationMode ? t('inspirationAria') : t('buttonAria'),
    'aria-expanded': inspirationMode ? inspirationOpen : undefined,
    'data-mode': modeState.mode,
    title,
    onClick,
  },
  ModeIcon('dsep-icon', modeState.mode),
  InspirationRays(),
  ),
  modeState.refineAndSend ? React.createElement('button', {
    type: 'button',
    className: 'dsep-send',
    onMouseDown: keepComposerFocus,
    disabled: sendDisabled,
    'aria-label': t(busy ? 'buttonTitleBusy' : 'buttonSend'),
    title: t('buttonSend'),
    onClick: onSend,
  }, SendIcon()) : null,
  slide.bar !== null ? SlideBar({ view: slide.bar, t }) : null,
  )
}
