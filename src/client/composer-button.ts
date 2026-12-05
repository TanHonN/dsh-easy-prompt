/** The composer toolbar star and its draft/refinement actions. */
import React from 'react'
import { splitCommand } from '../command.js'
import type { TFn } from './locales.js'
import { useModeSlide, useModeState } from './mode.js'
import { SlideBar } from './mode-views.js'
import { claimOnboarding, dismissOnboarding } from './onboarding.js'
import { applyRefine, cancelRefine, draftBaseline, draftMatches, failedIterate, iterateRefine, retryRefine, revertRefine, runImprove } from './refine.js'
import { useRefineShortcut } from './shortcut.js'
import { clear, storeFor, type AttachmentSerializer, type InputActionsFace } from './store.js'
import { autoSuggest, clickSuggest, closeOnEdit, doubtSuggestions, retireSuggestions } from './suggest.js'
import { SUGGEST_RAYS } from './styles.js'
import { capsuleButton, keepComposerFocus, ModeIcon } from './ui-controls.js'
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
   * star cannot tell whether the agent is replying and suggestions are only made on demand.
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
 * The Stardea rays the star wears on an empty composer, one arm per corner (styles.ts shows a short
 * dash of each as a ray, or a long one as an arm of the X while the suggestions are open).
 */
function SuggestRays(): React.ReactElement {
  const { centre, tips, strokeWidth } = SUGGEST_RAYS
  return React.createElement('svg', { className: 'dsmp-rays', viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false' },
    ...tips.map(([x, y], index) => React.createElement('path', {
      key: index,
      className: 'dsmp-ray',
      d: 'M' + String(centre) + ' ' + String(centre) + 'L' + String(x) + ' ' + String(y),
      fill: 'none', stroke: 'currentColor', strokeWidth: String(strokeWidth), strokeLinecap: 'round',
    })))
}

/** What the session's agent is doing, as far as next-step suggestions care. */
interface AgentActivity {
  /**
   * The agent is replying now, or a message just sent is on its way to it: there is no finished
   * reply to suggest from yet.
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
 * show the empty-composer (suggest) state for that gap after every send (user bug report).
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
 * Composer button: one click replaces the draft in place; a second click while
 * busy cancels. Disabled on a slash command with no body. While the composer
 * still holds the refined text it renders as the Revert | Retry capsule instead.
 *
 * On an empty composer a click opens the next-step suggestions instead (suggest.ts), and a click
 * while they are open closes them. The mode glyph then wears the Stardea rays, and while the
 * suggestions are open it fades out and the rays close into an X (user decision). Disabled on an
 * empty composer until the agent has finished a reply.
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
  // An empty composer (attachments do not count: a suggestion only fills in the text): a click
  // works the next-step suggestions rather than a refine.
  const suggestMode = !busy && draft.trim() === ''
  const actions = props.inputActions ?? null
  const pending = state?.phase === 'pending'
  const conflict = pending && !draftMatches(state.baseline, draft, revision, attachmentIds, actions)

  // Sibling slots can use the mounted composer for suggestions and failure Retry. A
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

  React.useLayoutEffect(() => {
    if (pending && !conflict && !frozen && sessionId !== undefined && actions !== null) {
      applyRefine(sessionId, draft, revision, actions)
    }
  }, [pending, conflict, frozen, sessionId, actions, draft, revision, attachmentIds])

  // The star's click and configured shortcut share this action and its disabled check.
  // On an empty composer the star asks for next-step suggestions, which need a finished reply.
  const noReplyYet = activity.blank || activity.running
  const isDisabled = pending || (!busy && (suggestMode ? actions === null || noReplyYet : blocked || actions === null))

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
    if (draft.trim() === '') {
      clickSuggest(sessionId, t)
      return
    }
    runImprove(sessionId, draft, draftBaseline(draft, revision, attachmentIds, actions), t)
  }, [sessionId, actions, draft, revision, attachmentIds, t, slide.endsSlide, isDisabled])

  // The suggestions belong to an empty composer: typing (or sending) closes them. Rechecked when the
  // popover opens too: a reply that lands after the user started typing must not leave it open.
  const suggestOpen = state !== null && state.suggest.open
  React.useEffect(() => { if (sessionId !== undefined) closeOnEdit(sessionId, draft) }, [sessionId, draft, suggestOpen])

  // Back from another session: replies there went unseen, so the made suggestions wait for the host
  // to confirm them. Declared before the auto-suggest effect so it runs first on mount.
  React.useEffect(() => { if (sessionId !== undefined) doubtSuggestions(sessionId) }, [sessionId])

  // Auto-suggest: whenever the session shows (it returns) and whenever the agent finishes a reply,
  // fetch that reply's suggestions; the host made them already, or makes them once.
  const draftNow = React.useRef(draft)
  draftNow.current = draft
  const auto = modeState.autoSuggest && !activity.blank
  React.useEffect(() => {
    if (sessionId === undefined || !auto || activity.running) return
    void autoSuggest(sessionId, () => draftNow.current, t)
  }, [sessionId, auto, activity.running, t])
  // A message was sent and the agent is replying: the suggestions belong to the reply before it.
  React.useEffect(() => { if (sessionId !== undefined && activity.running) retireSuggestions(sessionId) }, [sessionId, activity.running])

  const action = busy
    ? t('buttonTitleBusy')
    : suggestMode
      ? noReplyYet ? t('suggestWaitTitle') : suggestOpen ? t('suggestCloseTitle') : t('suggestTitle')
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

  // The shortcut follows the star, so the Revert | Retry | Iterate capsule has no shortcut.
  const rootRef = React.useRef<HTMLDivElement | null>(null)
  useRefineShortcut(onClick, modeState.refineShortcut, !refined && !isDisabled, rootRef)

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

  if (conflict && sessionId !== undefined) {
    return React.createElement('div', { className: 'dsmp-root', role: 'group', 'aria-label': t('pendingResult') },
      capsuleButton('dsmp-apply', 'apply', t('applyResultHint'), t('applyResult'), () => {
        if (actions !== null && !frozen) applyRefine(sessionId, draft, revision, actions, true)
      }, actions === null || frozen),
      React.createElement('span', { className: 'dsmp-divider', 'aria-hidden': 'true' }),
      capsuleButton('dsmp-revert', 'close', t('discardResultHint'), t('discardResult'), () => {
        if (storeFor(sessionId).phase === 'pending') clear(sessionId)
      }),
    )
  }

  if (refined) {
    // After a refine the button itself becomes the Revert | Retry | Iterate capsule: the same
    // plate, three segments split by hairline dividers (user decision: a third segment, not a menu).
    return React.createElement('div', { className: 'dsmp-root', 'data-refined': 'true', role: 'group' },
      capsuleButton('dsmp-revert', 'revert', t('revertTitle'), t('revert'), onRevert),
      React.createElement('span', { className: 'dsmp-divider', 'aria-hidden': 'true' }),
      capsuleButton('dsmp-retry', 'retry', t('retryTitle'), t('retry'), onRetry),
      React.createElement('span', { className: 'dsmp-divider', 'aria-hidden': 'true' }),
      capsuleButton('dsmp-iterate', 'iterate', t('iterateTitle'), t('iterate'), onIterate),
    )
  }

  // A click improves (or cancels while busy). Holding the star, or sliding it sideways, opens the
  // mode bar instead (see mode.ts); the glyph shows the active mode. The pointer handlers sit on the
  // capsule around the button, which then keeps the pointer for the rest of the slide.
  return React.createElement('div', {
    ref: rootRef,
    className: 'dsmp-root',
    'data-busy': busy ? 'true' : 'false',
    'data-mode': modeState.mode,
    // Absent with a draft, and while disabled (no reply yet, agent replying): a disabled star stays
    // plain and low-key, the rays appearing only once a click would work (user decision).
    'data-suggest': suggestMode && !isDisabled ? (suggestOpen ? 'open' : 'ready') : undefined,
    // A draft the star can act on: its rim turns blue, so it reads as active in its other role
    // (refine rather than next-step suggestions; user decision). Not while it is disabled.
    'data-armed': !suggestMode && !isDisabled ? 'true' : undefined,
    ...slide.handlers,
  },
  React.createElement('button', {
    type: 'button',
    className: 'dsmp-btn',
    onMouseDown: keepComposerFocus,
    disabled: isDisabled,
    'aria-label': suggestMode ? t('suggestAria') : t('buttonAria'),
    'aria-expanded': suggestMode ? suggestOpen : undefined,
    'data-mode': modeState.mode,
    title,
    onClick,
  },
  ModeIcon('dsmp-icon', modeState.mode),
  SuggestRays(),
  ),
  slide.bar !== null ? SlideBar({ view: slide.bar, t }) : null,
  )
}
