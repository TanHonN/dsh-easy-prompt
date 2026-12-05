/** Passive session indicators: the sidebar row and the composer's result bubble. */
import React from 'react'
import { splitCommand } from '../command.js'
import type { TFn } from './locales.js'
import { expireFailure, retryRefine } from './refine.js'
import { effortLabel } from './settings.js'
import { refineActivity, storeFor, subscribe, type Meta } from './store.js'
import { capsuleButton } from './ui-controls.js'
import { useSessionState } from './use-session-state.js'

/** Read-only activity for one sidebar row, even when its composer is not mounted. */
export function SidebarRefineActivity({ sessionId, t }: { sessionId: string; t: TFn }): React.ReactElement | null {
  const listen = React.useCallback((listener: () => void) => subscribe(sessionId, listener), [sessionId])
  const snapshot = React.useCallback(() => refineActivity(sessionId), [sessionId])
  const activity = React.useSyncExternalStore(listen, snapshot, snapshot)
  if (activity === null) return null

  const running = activity === 'running'
  const label = t(running ? 'sidebarRefineRunning' : 'sidebarRefineWaiting')
  return React.createElement('span', { className: 'dsmp-sidebar-activity', 'data-activity': activity, role: 'img', 'aria-label': label, title: label },
    React.createElement('svg', {
      className: running ? 'dsmp-sidebar-spinner' : undefined,
      viewBox: '0 0 12 12', width: '12', height: '12', 'aria-hidden': 'true', focusable: 'false',
    },
      React.createElement('path', {
        d: running ? 'M6 1.5A4.5 4.5 0 1 1 1.5 6' : 'M2 2.5H10V8H6L3.5 10V8H2Z',
        fill: 'none', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round', strokeLinejoin: 'round',
      }),
    ),
  )
}

/** Token use as `input(cached) - output`, e.g. `1200(3400) - 560`, in plain integers. */
function tokenReport(usage: NonNullable<Meta['usage']>): string {
  return String(usage.input) + '(' + String(usage.cached) + ') - ' + String(usage.output)
}

const EFFORT_FALLBACK_COPY = {
  'unsupported-override': 'effortUnsupported',
  'unsupported-session': 'effortSessionUnsupported',
  'capabilities-unavailable': 'effortCapabilitiesUnavailable',
} as const

function reasoningText(report: Meta['reasoning'], t: TFn): string {
  if (report === undefined) return ''
  const requested = effortLabel(report.requested, t)
  const effective = effortLabel(report.effective, t)
  const value = report.requested === report.effective ? effective : requested + ' → ' + effective
  const reason = report.fallback !== undefined ? ' (' + t(EFFORT_FALLBACK_COPY[report.fallback]) + ')' : ''
  return ' \u00b7 ' + t('settingsEffort') + ' ' + value + reason
}

/** Human-readable certificate: "保真 12/12 · 1.4x · 2.1s · tokens 1200(3400) - 560". */
function certificate(meta: Meta, t: TFn): string {
  const parts: string[] = []
  if (meta.anchors.total > 0) {
    parts.push(t('fidelity') + ' ' + String(meta.anchors.kept) + '/' + String(meta.anchors.total))
  }
  parts.push(meta.ratioLabel)
  parts.push((Math.round(meta.elapsedMs / 100) / 10).toFixed(1) + 's')
  if (meta.contextUsed !== 'none') parts.push(t('contextTag'))
  if (meta.questions !== undefined && meta.questions.answered > 0) {
    parts.push(t('answeredTag') + ' ' + String(meta.questions.answered) + '/' + String(meta.questions.asked))
  }
  if (meta.usage !== undefined) parts.push(t('tokens') + ' ' + tokenReport(meta.usage))
  return parts.join(' \u00b7 ')
}

/** Exit duration of the status bubble; must match `dsmp-bar-out` in styles.ts. */
const BUBBLE_EXIT_MS = 160
/** How long a success bubble stays before it hides. */
const BUBBLE_DONE_MS = 8000
/** How long a failure bubble stays before the session returns to idle. */
const BUBBLE_ERROR_MS = 12000

/** What the status bubble shows; null when it should be hidden. */
interface Bubble { kind: 'done' | 'error' | 'pending'; text: string }

function sameBubble(a: Bubble | null, b: Bubble | null): boolean {
  return a === b || (a !== null && b !== null && a.kind === b.kind && a.text === b.text)
}

function bubbleFor(state: ReturnType<typeof storeFor> | null, phase: string, hidden: boolean, t: TFn): Bubble | null {
  if (state === null || hidden) return null
  if (phase === 'pending') return { kind: 'pending', text: t('pendingStatus') + reasoningText(state.meta?.reasoning, t) }
  if (phase !== 'done' && phase !== 'error') return null
  if (phase === 'error') return { kind: 'error', text: state.error !== null ? state.error : t('err_UNKNOWN') }
  const meta = state.meta
  const note = meta !== null && meta.note !== '' ? t('preserved') + ' ' + meta.note : ''
  return { kind: 'done', text: t('done') + (meta !== null ? reasoningText(meta.reasoning, t) + ' \u00b7 ' + certificate(meta, t) : '') + (note !== '' ? ' \u00b7 ' + note : '') }
}

/**
 * Status bar, rendered above the composer card. Reads the store directly,
 * so it needs no slot props beyond the session id.
 */
export function StatusBar(props: { sessionId?: string; t: TFn }): React.ReactElement | null {
  const { sessionId, t } = props
  useSessionState(sessionId)
  const state = sessionId !== undefined ? storeFor(sessionId) : null
  const phase = state !== null ? state.phase : 'idle'
  const token = state !== null ? [state.enhanced.length, state.error ?? '', state.meta !== null ? state.meta.elapsedMs : 0].join(':') : ''
  const [hiddenToken, setHiddenToken] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (sessionId === undefined) return undefined
    if (phase !== 'done' && phase !== 'error') return undefined
    const ms = phase === 'done' ? BUBBLE_DONE_MS : BUBBLE_ERROR_MS
    // A finished refine only hides the bar: clearing the store would drop the backup the
    // composer capsule needs for Revert/Retry until the draft is edited or sent.
    const timer = window.setTimeout(() => {
      if (phase === 'done') setHiddenToken(token)
      else expireFailure(sessionId)
    }, ms)
    return () => { window.clearTimeout(timer) }
  }, [sessionId, phase, token])

  // Each refine's success bubble shows once. The bar that first displays it claims it in the
  // store; a bar that later finds it claimed by someone else stays hidden. That covers both
  // ways the host can bring a session back: remounting the bar, or re-rendering the same bar
  // with another session id and then this one — hence a claim token per (instance, session).
  const claim = React.useRef<{ sessionId: string | undefined; token: object }>({ sessionId, token: {} })
  if (claim.current.sessionId !== sessionId) claim.current = { sessionId, token: {} }
  const self = claim.current.token
  const claimable = state !== null && phase === 'done' && state.doneBubbleOwner === null
  React.useEffect(() => {
    // Claimed after commit so a discarded render (StrictMode) cannot claim it unseen.
    if (claimable && state !== null) state.doneBubbleOwner = self
  }, [claimable, state, self])
  const doneHidden = hiddenToken === token || (state !== null && state.doneBubbleOwner !== null && state.doneBubbleOwner !== self)
  const bubble = bubbleFor(state, phase, phase === 'done' && doneHidden, t)

  // Keep the last bubble mounted briefly after it is hidden so it can slide down and fade
  // out; React would otherwise remove it at once. Adjusting state during render is React's
  // documented way to react to a prop/store change without an extra committed frame.
  const [shown, setShown] = React.useState<Bubble | null>(null)
  const [leaving, setLeaving] = React.useState<Bubble | null>(null)
  if (!sameBubble(bubble, shown)) {
    setLeaving(bubble === null ? shown : null)
    setShown(bubble)
  }

  React.useEffect(() => {
    if (leaving === null) return undefined
    // A timer rather than animationend: with reduced motion the animation never runs.
    const timer = window.setTimeout(() => { setLeaving(null) }, BUBBLE_EXIT_MS)
    return () => { window.clearTimeout(timer) }
  }, [leaving])

  // Retry resends the draft the failed request started from (kept as `backup`); the host
  // still holds any follow-up answers given for it, so the follow-up panel is not shown again.
  // The overlay anchor sits inside the composer card, whose own click handler (workspace
  // trigger) must not also fire.
  const onRetry = React.useCallback((event: React.MouseEvent) => {
    event.stopPropagation()
    if (sessionId === undefined) return
    const current = storeFor(sessionId)
    if (current.phase !== 'error' || current.actions === null) return
    retryRefine(sessionId, t)
  }, [sessionId, t])

  const visible = bubble ?? leaving
  if (visible === null) return null
  const canRetry = visible.kind === 'error' && state !== null && splitCommand(state.backup).body !== ''
  return React.createElement('div', {
    className: 'dsmp-bar',
    'data-kind': visible.kind,
    'data-state': bubble === null ? 'leaving' : 'entering',
  },
  React.createElement('span', { className: 'dsmp-bar-text', title: visible.kind !== 'error' ? visible.text : undefined, role: visible.kind === 'pending' ? 'status' : undefined }, visible.text),
  canRetry
    ? capsuleButton('dsmp-bar-retry', 'retry', t('retryFailedTitle'), t('retry'), onRetry)
    : null,
  )
}
