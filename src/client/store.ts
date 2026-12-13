/**
 * Per-session enhancement state shared by the composer, status bar, and sidebar icon.
 * They live in the same client module instance and address this store by session id,
 * independently of the selected session.
 *
 * @module dsh-easy-prompt/client/store
 */

import type { ReasoningReport } from '../llm-call.js'
import { DEFAULT_SHOW_SIDEBAR_REFINE_STATUS, type Mode } from '../settings-fields.js'

/** Minimal composer action face the plugin uses. */
export interface InputActionsFace {
  setDraft(text: string): void
  captureInsertion?(): { draftRev: number }
  submit?(): void
}

/** Comparison point for a rewrite. Revisions belong only to the shell that issued them. */
export interface DraftBaseline {
  text: string
  revision: number | undefined
  attachmentIds: readonly string[]
  owner: WeakRef<InputActionsFace> | undefined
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
  /** Session lookup rounds used; absent from hosts older than this client. */
  lookups?: number
  /**
   * Token use summed over every model call of the refine (Completion calls included):
   * cache-miss input, cache-hit input, output. Absent when no call reported usage.
   */
  usage?: { input: number; cached: number; output: number }
  reasoning?: ReasoningReport
}

/**
 * One Completion candidate answer. `source` is 'web' | 'conversation' | 'proposal' today; kept
 * as a string so a candidate answer from a newer host still shows (just without a source tag).
 */
export interface CandidateAnswer {
  id: string
  text: string
  source: string
}

/** Inline note under a question: a failed Completion click, or one that found nothing new. */
export interface AskNotice {
  kind: 'error' | 'info'
  text: string
}

/** One follow-up question and the user's answer draft for it. */
export interface AskQuestion {
  readonly id: string
  readonly question: string
  /** Completion candidate answers arrive in order; every click appends. */
  readonly candidateAnswers: CandidateAnswer[]
  /** Ids of the checked candidate answers. */
  readonly selected: Set<string>
  /** The user's own words. */
  custom: string
  /** A Completion request for this question is in flight. */
  pending: boolean
  /** Note left by the last Completion click; cleared when the next one starts. */
  notice: AskNotice | null
}

/**
 * Follow-up questions the host is waiting on. The panel's drafts (candidate answers, ticks, own words)
 * live here rather than in the panel component: switching sessions unmounts the panel, and
 * Completion candidate answers cost model calls, so a remount must find them again.
 */
export interface AskRun {
  readonly runId: string
  readonly questions: readonly AskQuestion[]
  /**
   * Aborts this run's Completion requests when the panel closes: the candidate answers would have nowhere
   * to show, and the host should not keep extending the refine's conversation for them.
   */
  readonly completion: AbortController
  /** Withdraws the panel from the composer seat; set once it is published, safe to call twice. */
  unpublish: () => void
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

/**
 * One refine an Iterate built on: what the composer showed before the iterate, so Revert can
 * step back to it (user decision: one version per click).
 */
export interface RefineVersion {
  backup: string
  enhanced: string
  meta: Meta | null
  mode: Mode | null
}

/** The plane authorized one send for this run; its target shell is weakly held by the baseline. */
export interface SendIntent {
  eligible: boolean
}

/** Per-session state. */
export interface SessionState {
  phase: 'idle' | 'busy' | 'pending' | 'done' | 'error'
  /** A rewrite finished while this session was not visible; survives sidebar row remounts. */
  unreadRefine: boolean
  /** Draft that may be replaced automatically, independent of the text sent to the model. */
  baseline: DraftBaseline | null
  sendIntent: SendIntent | null
  /** The text this refine started from: the draft, or the refined version an Iterate built on. */
  backup: string
  /**
   * The mode this refine was asked for explicitly, or null for the settings page's mode. Iterate
   * and its Retry name the mode of the version they build on, so iterating stays consistent.
   */
  mode: Mode | null
  /** The refines Iterate built on, oldest first; Revert steps back through them one per click. */
  trail: RefineVersion[]
  /** The successful rewrite, held in the session before it is written into the composer. */
  enhanced: string
  meta: Meta | null
  error: string | null
  /** Set while a request is in flight so the button can cancel it. */
  controller: AbortController | null
  /** The mounted composer actions, cleared when its slot unmounts. */
  actions: InputActionsFace | null
  /**
   * The composer's attachment ids and their serializer, captured like `actions` so every
   * refine (button, capsule Retry, error-bubble Retry) sends the attachments in the
   * composer at that moment. Refining never changes them.
   */
  attachmentIds: readonly string[]
  serialize: AttachmentSerializer | null
  /**
   * The status-bar instance that showed this refine's success bubble, or null before any has.
   * Kept here, not in the component, because navigating away unmounts the bar and a fresh
   * instance must know the bubble was already shown (it showed again on every return).
   */
  doneBubbleOwner: object | null
  /**
   * The open follow-up questions, or null. Only set while `phase` is 'busy' (the refine waits
   * for the answers); the draft they are about is `backup`.
   */
  ask: AskRun | null
  /** Inspiration prompts (independent of the refine phase above). */
  inspiration: InspirationState
}

const states = new Map<string, SessionState>()
const listeners = new Map<string, Set<() => void>>()
// Undefined means host navigation is unavailable; null means no conversation is visible.
let visibleRefineSession: string | null | undefined
let navigationRevision = 0

/** Revoke outstanding one-shot sends when the saved feature setting is turned off. */
export function revokeAllSendIntents(): void {
  for (const state of states.values()) {
    if (state.sendIntent !== null) state.sendIntent.eligible = false
  }
}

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
  return { phase: 'idle', unreadRefine: false, baseline: null, sendIntent: null, backup: '', mode: null, trail: [], enhanced: '', meta: null, error: null, controller: null, actions: null, attachmentIds: [], serialize: null, doneBubbleOwner: null, ask: null,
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
export function refineActivity(sessionId: string): 'running' | 'waiting' | 'unread' | null {
  if (!sidebarRefineStatusEnabled) return null
  const state = states.get(sessionId)
  if (state?.phase === 'busy') return state.ask === null ? 'running' : 'waiting'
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
 * Withdraw one session's follow-up panel, if open. Does not notify: every caller settles the
 * phase right after and notifies once for both changes.
 *
 * @param sessionId - the session whose panel goes.
 */
export function closeAsk(sessionId: string): void {
  const state = storeFor(sessionId)
  if (state.ask === null) return
  state.ask.unpublish()
  state.ask.completion.abort()
  state.ask = null
}

/**
 * Reset one session to idle, dropping any stale Revert/Retry information.
 *
 * @param sessionId - the session to reset.
 * @param phase - the phase to land on.
 * @param error - message for the error phase.
 */
export function clear(sessionId: string, phase: 'idle' | 'error' = 'idle', error: string | null = null): void {
  // The composer faces (actions, attachments) survive a reset; only the refine result goes.
  const state = storeFor(sessionId)
  state.phase = phase
  state.error = error
  state.backup = ''
  state.baseline = null
  state.sendIntent = null
  state.mode = null
  state.trail = []
  state.enhanced = ''
  state.meta = null
  state.controller = null
  state.doneBubbleOwner = null
  notify(sessionId)
}
