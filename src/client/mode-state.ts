/**
 * Profile defaults and session-local state for the composer's improvement mode.
 *
 * The settings-page mode is only the default for sessions not yet seen. Each session captures that
 * default once and stores later choices in browser-local storage, independently of the profile.
 * The pointer / keyboard interaction that selects a mode lives in mode.ts.
 *
 * @module dsh-easy-prompt/client/mode-state
 */

import React from 'react'
import {
  DEFAULT_AUTO_INSPIRATION, DEFAULT_MODE, DEFAULT_MULTI_DRAFTS_ENABLED, DEFAULT_REFINE_AND_SEND,
  DEFAULT_SHOW_SIDEBAR_REFINE_STATUS, MODE_FIELD, MODE_VALUES, SHORTCUT_DEFAULTS, SHOW_SIDEBAR_REFINE_STATUS_FIELD,
  savedMode, shortcutOf, type Mode, type ShortcutField,
} from '../settings-fields.js'
import { asRecord } from '../values.js'
import { FIELD } from './settings.js'
import { revokeAllSendIntents, setSidebarRefineStatusEnabled } from './store.js'

/** The slice of a host `ConfigForm` (`configForms.get(entryId)`, ui-settings) this state reads. */
interface ModeForm {
  getSnapshot(): { readonly status?: unknown; readonly value?: unknown; readonly writable?: unknown }
  subscribe(listener: () => void): () => void
  set(field: string, value: unknown): Promise<boolean>
}

function isModeForm(value: unknown): value is ModeForm {
  const form = value as Partial<Record<keyof ModeForm, unknown>> | null | undefined
  return typeof form?.getSnapshot === 'function' && typeof form.subscribe === 'function' && typeof form.set === 'function'
}

/** What the star shows, and whether a slide may change it. */
export interface ModeState extends Readonly<Record<ShortcutField, string>> {
  readonly mode: Mode
  readonly switchable: boolean
  /** The saved auto-inspiration default, read from the same entry form as the mode. */
  readonly autoInspiration: boolean
  readonly multiDraftsEnabled: boolean
  readonly refineAndSend: boolean
  /** The profile records that the first-use window was shown or dismissed (see onboarding.ts). */
  readonly onboardingSeen: boolean
}

/** Without the host form the star shows the default mode and cannot switch. */
const NO_FORM: ModeState = Object.freeze({
  mode: DEFAULT_MODE,
  switchable: false,
  autoInspiration: DEFAULT_AUTO_INSPIRATION,
  multiDraftsEnabled: DEFAULT_MULTI_DRAFTS_ENABLED,
  ...SHORTCUT_DEFAULTS,
  refineAndSend: DEFAULT_REFINE_AND_SEND,
  onboardingSeen: false,
})

let form: ModeForm | null = null
let state: ModeState = NO_FORM
/** Whether the profile form has supplied a stable default to initialize new session records. */
let defaultModeReady = false
/** Cached per-session mode; undefined means not initialized yet. */
const sessionModes = new Map<string, Mode | undefined>()
const sessionSnapshots = new Map<string, { readonly base: ModeState; readonly mode: Mode; readonly state: ModeState }>()
const listeners = new Set<() => void>()
const SESSION_MODE_PREFIX = 'dsh-easy-prompt.session-mode.v1:'
const FORM_READY = 'ready'

function publish(): void {
  sessionSnapshots.clear()
  for (const listener of listeners) {
    try { listener() } catch { /* one bad subscriber must not stop the rest */ }
  }
}

function persistSessionMode(sessionId: string, mode: Mode): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(SESSION_MODE_PREFIX + encodeURIComponent(sessionId), mode)
  } catch { /* The in-memory selection still works until this client reloads. */ }
}

/** A session captures the profile default once; later profile edits affect new sessions only. */
function sessionMode(sessionId: string): Mode {
  if (sessionModes.has(sessionId)) {
    const cached = sessionModes.get(sessionId)
    if (cached !== undefined) return cached
  } else {
    let stored: unknown
    try {
      if (typeof window !== 'undefined') stored = window.localStorage.getItem(SESSION_MODE_PREFIX + encodeURIComponent(sessionId))
    } catch { /* A denied read falls back to the profile default. */ }
    if (typeof stored === 'string' && MODE_VALUES.includes(stored as Mode)) {
      sessionModes.set(sessionId, stored as Mode)
      return stored as Mode
    }
    sessionModes.set(sessionId, undefined)
  }
  return state.mode
}

function initializeSessionMode(sessionId: string): void {
  if (!defaultModeReady || sessionModes.get(sessionId) !== undefined) return
  const initial = state.mode
  sessionModes.set(sessionId, initial)
  persistSessionMode(sessionId, initial)
}

export function modeStateForSession(sessionId: string | undefined): ModeState {
  if (sessionId === undefined || sessionId === '') return state
  const mode = sessionMode(sessionId)
  const cached = sessionSnapshots.get(sessionId)
  if (cached !== undefined && cached.base === state && cached.mode === mode) return cached.state
  const next = { ...state, mode }
  sessionSnapshots.set(sessionId, { base: state, mode, state: next })
  return next
}

/** Recompute the profile defaults; existing session-specific modes are never overwritten. */
function refresh(): void {
  let next = NO_FORM
  let sidebarEnabled: boolean = DEFAULT_SHOW_SIDEBAR_REFINE_STATUS
  let nextDefaultModeReady = false
  if (form !== null) {
    const snapshot = form.getSnapshot()
    const value = asRecord(snapshot.value)
    nextDefaultModeReady = snapshot.status === FORM_READY
    const showSidebarStatus = value[SHOW_SIDEBAR_REFINE_STATUS_FIELD]
    if (typeof showSidebarStatus === 'boolean') sidebarEnabled = showSidebarStatus
    const auto = value[FIELD.autoInspiration]
    const multiDraftsEnabled = value[FIELD.multiDraftsEnabled]
    const refineAndSend = value[FIELD.refineAndSend]
    next = {
      mode: savedMode(value[MODE_FIELD]),
      switchable: snapshot.status === FORM_READY && snapshot.writable === true,
      autoInspiration: typeof auto === 'boolean' ? auto : DEFAULT_AUTO_INSPIRATION,
      multiDraftsEnabled: typeof multiDraftsEnabled === 'boolean' ? multiDraftsEnabled : DEFAULT_MULTI_DRAFTS_ENABLED,
      refineShortcut: shortcutOf('refineShortcut', value.refineShortcut),
      refineAndSend: typeof refineAndSend === 'boolean' ? refineAndSend : DEFAULT_REFINE_AND_SEND,
      refineAndSendShortcut: shortcutOf('refineAndSendShortcut', value.refineAndSendShortcut),
      nextDraftShortcut: shortcutOf('nextDraftShortcut', value.nextDraftShortcut),
      revertShortcut: shortcutOf('revertShortcut', value.revertShortcut),
      retryShortcut: shortcutOf('retryShortcut', value.retryShortcut),
      iterateShortcut: shortcutOf('iterateShortcut', value.iterateShortcut),
      onboardingSeen: value[FIELD.onboardingSeen] === true,
    }
  }
  setSidebarRefineStatusEnabled(sidebarEnabled)
  if (next.mode === state.mode && next.switchable === state.switchable
    && next.autoInspiration === state.autoInspiration && next.multiDraftsEnabled === state.multiDraftsEnabled
    && next.refineShortcut === state.refineShortcut && next.refineAndSend === state.refineAndSend
    && next.refineAndSendShortcut === state.refineAndSendShortcut && next.nextDraftShortcut === state.nextDraftShortcut
    && next.revertShortcut === state.revertShortcut
    && next.retryShortcut === state.retryShortcut && next.iterateShortcut === state.iterateShortcut
    && next.onboardingSeen === state.onboardingSeen && nextDefaultModeReady === defaultModeReady) return
  if (next.refineAndSend === false && state.refineAndSend) revokeAllSendIntents()
  state = next
  defaultModeReady = nextDefaultModeReady
  publish()
}

/** Current saved preference, also used when a refine finishes after its composer unmounts. */
export function refineAndSendEnabled(): boolean { return state.refineAndSend }

/**
 * Hand the switch this plugin's host entry form.
 *
 * @param candidate - `configForms.get(ENTRY_ID)`; anything without the form's methods is ignored.
 * @returns undoes it: saved session modes remain; uninitialized sessions use the fallback default.
 */
export function provideModeForm(candidate: unknown): () => void {
  if (!isModeForm(candidate)) return () => {}
  const own = candidate
  form = own
  const off = own.subscribe(refresh)
  refresh()
  return () => {
    off()
    if (form !== own) return
    form = null
    refresh()
  }
}

/** Save a mode selected by this session's composer; the profile default is never changed. */
export function selectSessionMode(sessionId: string | undefined, next: Mode): void {
  if (sessionId === undefined || sessionId === '' || !state.switchable || next === sessionMode(sessionId)) return
  sessionModes.set(sessionId, next)
  persistSessionMode(sessionId, next)
  publish()
}

/** Record in the profile that the first-use window was shown or dismissed. */
export function recordOnboardingSeen(): boolean {
  const target = form
  if (state.onboardingSeen) return true
  if (target === null || !state.switchable) return false
  try {
    // A refused or failed write is caught here; the window still closes for this page load.
    void target.set(FIELD.onboardingSeen, true).catch(() => {})
    return true
  } catch {
    return false
  }
}

/** Whether the profile records that the first-use window was shown or dismissed. */
export function onboardingSeenInProfile(): boolean { return state.onboardingSeen }

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The session mode and saved profile preferences. Re-renders when either changes. */
export function useModeState(sessionId?: string): ModeState {
  const getSnapshot = (): ModeState => sessionId === undefined ? state : modeStateForSession(sessionId)
  const snapshot = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  React.useEffect(() => {
    if (sessionId !== undefined && sessionId !== '') initializeSessionMode(sessionId)
  }, [sessionId, snapshot])
  return snapshot
}
