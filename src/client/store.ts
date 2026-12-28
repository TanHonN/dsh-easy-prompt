/**
 * Per-session enhancement state shared by the composer, status bar, and sidebar icon.
 * They live in the same client module instance and address this store by session id,
 * independently of the selected session.
 *
 * @module dsh-easy-prompt/client/store
 */

import type { ReasoningReport } from '../llm-call.js'
import { DEFAULT_SHOW_SIDEBAR_REFINE_STATUS, type Mode } from '../settings-fields.js'
import type { DraftSessionInput } from './draft-editor.js'

/** Minimal composer action face the plugin uses. */
export interface InputActionsFace {
  setDraft(text: string): void
  captureInsertion?(): { draftRev: number }
  insertQuote?(text: string): boolean
  submit?(): void
}

/** Draft contents available from the mounted seat or the owning Session input service. */
export interface RefineDraft {
  text: string
  revision: number | undefined
  attachmentIds: readonly string[]
}

/** Native Session input, whose owner keeps both snapshots alive while the button is detached. */
export type RefineInputSource = Pick<DraftSessionInput, 'state' | 'draftSnapshot' | 'insertQuote'>

/** Comparison point for a rewrite. Revisions belong only to the shell that issued them. */
export interface DraftBaseline extends RefineDraft {
  owner: WeakRef<InputActionsFace> | undefined
  selectionVersion: number
}

/** Serializes the composer's draft attachments (by id) to their wire form. */
export type AttachmentSerializer = (ids: readonly string[]) => Promise<readonly unknown[]>

/** Quality certificate returned by the host. */
export interface Meta {
  mode: Mode
  model: string
  ratio: number
  ratioLabel: string
  elapsedMs: number
  anchors: { total: number; kept: number; reinjected: number }
  note: string
  contextUsed: string
  /** Follow-up questions; absent from hosts older than this client. */
  questions?: { asked: number; answered: number }
  nativeQuestionShown?: true
  /** Session lookup rounds used; absent from hosts older than this client. */
  lookups?: number
  /**
   * Token use summed over every model call of the refine:
   * cache-miss input, cache-hit input, output. Absent when no call reported usage.
   */
  usage?: { input: number; cached: number; output: number }
  reasoning?: ReasoningReport
}

/**
 * Inspiration prompts for an empty composer. They outlive the popover: closing it keeps them,
 * and the next click on the star shows them again without asking the model (user decision).
 */
export interface InspirationState {
  /** Every prompt made for the conversation's current point, oldest first. */
  prompts: readonly string[]
  /** That point's identity, as the host reported it; '' before any reply. */
  key: string
  /**
   * Whether `prompts` are known to belong to the conversation's present point: set by a host
   * reply, cleared when a new turn starts or the composer mounts again (the conversation may have
   * moved on unseen). Until then the popover hides them and shows placeholders, so the previous
   * round's prompts never flash before the new ones (user bug report).
   */
  current: boolean
  /** Whether the popover shows. */
  open: boolean
  /** The panel was opened before the agent had finished a reply to base inspiration on. */
  waitingForReply: boolean
  /** The point whose popover the user closed: automatic runs do not reopen it. */
  dismissedKey: string
  /** The request in flight; aborting it stops waiting (the host keeps what it generates). */
  controller: AbortController | null
  /**
   * Whether that request may generate: true for "more", or while nothing current is shown. A reopen
   * that only re-reads the made prompts shows no progress, so it does not flicker.
   */
  generating: boolean
  /** Why the last request gave nothing new, shown in the popover; null when it did. */
  error: string | null
}

/** Last result actually written, not merely returned by the host. */
export interface AppliedRefinement {
  readonly text: string
  readonly mode: Mode | null
}

/** The plane authorized one send for this run; its target shell is weakly held by the baseline. */
export interface SendIntent {
  eligible: boolean
  /** The original Session's native snapshot, still readable when the button is detached. */
  source?: WeakRef<RefineInputSource>
  /** Do not send through a detached input when a native question temporarily took its seat. */
  waitForMountedComposer?: boolean
}

/** The inputs for one attempt. Object identity distinguishes identical requests and their bubbles. */
export interface RefineAttempt {
  readonly text: string
  readonly feedback: string
  readonly mode: Mode | null
  /** The status bar that first showed this attempt's success, across navigation/remounts. */
  doneBubbleOwner: object | null
}

/** Per-session state. */
export interface SessionState {
  phase: 'idle' | 'busy' | 'pending' | 'done' | 'error'
  /** A rewrite finished while this session was not visible; survives sidebar row remounts. */
  unreadRefine: boolean
  /** Draft that may be replaced automatically, independent of the text sent to the model. */
  baseline: DraftBaseline | null
  sendIntent: SendIntent | null
  /** Retained through pending, done and error, including the inputs for a failure retry. */
  attempt: RefineAttempt | null
  /** Kept separately so a cancellation, failure, or discarded reply cannot replace it. */
  lastApplied: AppliedRefinement | null
  /** The successful rewrite, held in the session before it is written into the composer. */
  enhanced: string
  meta: Meta | null
  error: string | null
  /** Set while a request is in flight so the button can cancel it. */
  controller: AbortController | null
  /** The mounted composer actions, cleared when its slot unmounts. */
  actions: InputActionsFace | null
  /** Retry prefers the live Session input, falling back to the last committed seat snapshot. */
  inputSource: RefineInputSource | undefined
  mountedDraft: (RefineDraft & { frozen: boolean }) | null
  serialize: AttachmentSerializer | null
  /** Inspiration prompts (independent of the refine phase above). */
  inspiration: InspirationState
}

const states = new Map<string, SessionState>()
const listeners = new Map<string, Set<() => void>>()
// Undefined means host navigation is unavailable; null means no conversation is visible.
let visibleRefineSession: string | null | undefined
let navigationRevision = 0
let sendAuthorizationRevision = 0
let nativeQuestionSessions: ReadonlySet<string> = new Set()
let canObserveNativeQuestions = false

export function nativeQuestionsAvailable(): boolean { return canObserveNativeQuestions }
export function hasNativeQuestion(sessionId: string | undefined): boolean {
  return sessionId !== undefined && nativeQuestionSessions.has(sessionId)
}

/** Track only our native cards, not questions from the conversation's Agent. */
export function setNativeQuestions(sessions: ReadonlySet<string>, available: boolean): void {
  const previous = nativeQuestionSessions
  nativeQuestionSessions = sessions
  canObserveNativeQuestions = available
  for (const sessionId of sessions) {
    const state = states.get(sessionId)
    if (state?.sendIntent != null) state.sendIntent.waitForMountedComposer = true
    if (!previous.has(sessionId)) notify(sessionId)
  }
  for (const sessionId of previous) if (!sessions.has(sessionId)) notify(sessionId)
}

/** Revoke outstanding one-shot sends on client teardown or when the feature is turned off. */
export function revokeAllSendIntents(): void {
  sendAuthorizationRevision += 1
  for (const state of states.values()) {
    if (state.sendIntent !== null) state.sendIntent.eligible = false
  }
}

/** Also invalidates an authorization already consumed to write a result, but not yet submitted. */
export function refineSendAuthorizationRevision(): number { return sendAuthorizationRevision }

/** Preserve a send on A→B navigation; revoke it on same-session remount or leaving the session surface. */
export function shouldRevokeSendIntentOnUnmount(sessionId: string | undefined): boolean {
  return sessionId === undefined || typeof visibleRefineSession !== 'string' || visibleRefineSession === sessionId
}

/** Changes even when the user leaves and returns before a rewrite settles. */
export function refineNavigationRevision(sessionId: string): number | undefined {
  return visibleRefineSession === undefined || visibleRefineSession === sessionId ? navigationRevision : undefined
}

/** Only known visibility can safely carry a send through an unmounted input slot. */
export function isVisibleRefineSession(sessionId: string): boolean { return visibleRefineSession === sessionId }
let sidebarRefineStatusEnabled: boolean = DEFAULT_SHOW_SIDEBAR_REFINE_STATUS

function fresh(): SessionState {
  return { phase: 'idle', unreadRefine: false, baseline: null, sendIntent: null, attempt: null, lastApplied: null, enhanced: '', meta: null, error: null, controller: null, actions: null, inputSource: undefined, mountedDraft: null, serialize: null,
    inspiration: { prompts: [], key: '', current: false, open: false, waitingForReply: false, dismissedKey: '', controller: null, generating: false, error: null } }
}

/** State for one session, created on first use. */
export function storeFor(sessionId: string): SessionState {
  let state = states.get(sessionId)
  if (state === undefined) { state = fresh(); states.set(sessionId, state) }
  return state
}

/** Mark an accepted reply before publishing its pending phase. */
export function recordRefineSuccess(sessionId: string): void {
  if (sidebarRefineStatusEnabled && visibleRefineSession !== undefined) {
    storeFor(sessionId).unreadRefine = visibleRefineSession !== sessionId
  }
}

/** Change only sidebar presentation; completed marks must not return on re-enable. */
export function setSidebarRefineStatusEnabled(enabled: boolean): void {
  if (enabled === sidebarRefineStatusEnabled) return
  sidebarRefineStatusEnabled = enabled
  if (!enabled) {
    for (const state of states.values()) state.unreadRefine = false
  }
  for (const sessionId of listeners.keys()) notify(sessionId)
}

/** A visible session has been visited, regardless of how the host navigated to it. */
export function setVisibleRefineSession(sessionId: string | null | undefined): void {
  if (visibleRefineSession !== sessionId) navigationRevision += 1
  const previous = visibleRefineSession
  if (typeof previous === 'string' && sessionId === null) {
    // A global panel or empty main area takes the composer away from this run.
    const state = states.get(previous)
    if (state !== undefined && state.sendIntent !== null) state.sendIntent.eligible = false
  }
  visibleRefineSession = sessionId
  if (typeof sessionId !== 'string') return
  const state = states.get(sessionId)
  if (state?.unreadRefine !== true) return
  state.unreadRefine = false
  notify(sessionId)
}

/** Sidebar snapshot, without allocating state for rows that have never run a refine. */
export function refineActivity(sessionId: string): 'running' | 'waiting' | 'unread' | 'error' | null {
  if (!sidebarRefineStatusEnabled) return null
  const state = states.get(sessionId)
  if (state?.phase === 'busy') return hasNativeQuestion(sessionId) ? 'waiting' : 'running'
  if (state?.phase === 'error') return 'error'
  return state?.unreadRefine === true ? 'unread' : null
}

/** Subscribe to changes for one session. */
export function subscribe(sessionId: string, listener: () => void): () => void {
  let set = listeners.get(sessionId)
  if (set === undefined) { set = new Set(); listeners.set(sessionId, set) }
  set.add(listener)
  return () => {
    if (set.delete(listener) && set.size === 0) listeners.delete(sessionId)
  }
}

/** Publish a change for one session. */
export function notify(sessionId: string): void {
  const set = listeners.get(sessionId)
  if (set === undefined) return
  for (const listener of set) {
    try { listener() } catch { /* one bad subscriber must not stop the rest */ }
  }
}

/**
 * Reset the current request without forgetting the last applied refinement.
 *
 * @param sessionId - the session to reset.
 */
export function clear(sessionId: string): void {
  // The composer faces (actions, attachments) survive a reset; only the refine result goes.
  const state = storeFor(sessionId)
  state.phase = 'idle'
  state.error = null
  state.attempt = null
  state.baseline = null
  state.sendIntent = null
  state.enhanced = ''
  state.meta = null
  state.controller = null
  notify(sessionId)
}
