/** Non-modal feedback attached to the composer that produced the last refinement. */
import React from 'react'
import { hostModule } from './host-modules.js'
import type { TFn } from './locales.js'
import { isComposerEvent, isShortcutComposition } from './shortcut.js'
import type { AppliedRefinement, InputActionsFace } from './store.js'
import { keepInOverlay, StrokeIcon } from './ui-controls.js'

export interface FeedbackTarget {
  sessionId: string
  actions: InputActionsFace
  result: AppliedRefinement
}

type FeedbackPortal = (children: React.ReactNode, container: Element) => React.ReactPortal
type OpenFeedback = FeedbackTarget & { anchor: Element; portal: FeedbackPortal }

/** The overlay anchor is a direct child of the card that owns the star. */
function feedbackAnchor(root: HTMLDivElement | null): Element | null {
  return root?.closest('[data-composer-card]')?.querySelector(':scope > [data-composer-overlay]') ?? null
}

/** Keep feedback out of the draft and leave the rest of the composer interactive. */
function FeedbackPopover({ id, t, editor, trigger, close, confirm }: {
  id: string; t: TFn; editor: React.RefObject<HTMLTextAreaElement>; trigger: React.RefObject<HTMLButtonElement>;
  close(): void; confirm(feedback: string): void
}): React.ReactElement {
  const [feedback, setFeedback] = React.useState('')
  const panel = React.useRef<HTMLElement>(null)
  const titleId = React.useId()
  const trimmed = feedback.trim()
  const restoreFocus = (): void => {
    const current = panel.current
    if (current?.contains(current.ownerDocument.activeElement)) trigger.current?.focus({ preventScroll: true })
  }
  const dismiss = (): void => { restoreFocus(); close() }
  return React.createElement('section', {
    ref: panel, id, className: 'dsep-feedback', role: 'dialog', 'aria-labelledby': titleId,
    onClick: keepInOverlay,
    onKeyDown: (event: React.KeyboardEvent) => {
      event.stopPropagation()
      if (event.key !== 'Escape' || event.defaultPrevented || isShortcutComposition(event.nativeEvent)) return
      event.preventDefault()
      dismiss()
    },
  },
  React.createElement('div', { className: 'dsep-feedback-head' },
    React.createElement('h3', { id: titleId }, t('feedbackTitle')),
    React.createElement('button', { type: 'button', className: 'dsep-feedback-close', 'aria-label': t('feedbackClose'), onClick: dismiss },
      StrokeIcon('dsep-feedback-close-icon', 'close'))),
  React.createElement('textarea', {
    ref: editor, rows: 2, value: feedback, 'aria-label': t('feedbackLabel'), placeholder: t('feedbackPlaceholder'),
    onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => setFeedback(event.target.value),
  }),
  React.createElement('div', { className: 'dsep-feedback-actions' },
    React.createElement('button', { type: 'button', 'data-primary': 'true', disabled: trimmed === '',
      onClick: () => { if (trimmed !== '') { restoreFocus(); confirm(trimmed) } } }, t('feedbackConfirm')),
  ))
}

/** Own the panel's anchor, keyboard handling, and validity across composer renders. */
export function useFeedbackPopover(root: React.RefObject<HTMLDivElement>, { sessionId, actions, result, draft, blocked }: {
  sessionId: string | undefined; actions: InputActionsFace | null; result: AppliedRefinement | null | undefined;
  draft: string; blocked: boolean
}) {
  const trigger = React.useRef<HTMLButtonElement>(null)
  const editor = React.useRef<HTMLTextAreaElement>(null)
  const id = React.useId()
  const [target, setTarget] = React.useState<OpenFeedback | null>(null)
  const open = target !== null && target.sessionId === sessionId && target.actions === actions
    && target.result === result && target.result.text === draft && !blocked && target.anchor.isConnected
  const close = React.useCallback(() => setTarget(null), [])
  const show = React.useCallback((next: FeedbackTarget): boolean => {
    const anchor = feedbackAnchor(root.current)
    const portal = (hostModule('react-dom') as { createPortal?: FeedbackPortal } | undefined)?.createPortal
    if (anchor === null || typeof portal !== 'function') return false
    setTarget({ ...next, anchor, portal })
    return true
  }, [root])

  // Returning to the original draft or session never reopens a dismissed panel.
  React.useLayoutEffect(() => { if (target !== null && !open) close() }, [target, open, close])
  React.useEffect(() => {
    if (!open || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
    const dismissFromComposer = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented || isShortcutComposition(event) || root.current === null
        || !isComposerEvent(event.target, root.current)) return
      event.preventDefault()
      close()
    }
    window.addEventListener('keydown', dismissFromComposer)
    return () => window.removeEventListener('keydown', dismissFromComposer)
  }, [open, root, close])

  return {
    open, show, close,
    trigger: {
      ref: trigger,
      'aria-controls': open ? id : undefined,
      'aria-keyshortcuts': open ? 'ArrowUp' : undefined,
      onKeyDown: (event: React.KeyboardEvent) => {
        if (event.key !== 'ArrowUp' || event.defaultPrevented || isShortcutComposition(event.nativeEvent) || editor.current === null) return
        event.preventDefault()
        editor.current.focus({ preventScroll: true })
      },
    },
    render(t: TFn, confirm: (target: FeedbackTarget, feedback: string) => void): React.ReactPortal | null {
      if (!open) return null
      return target.portal(React.createElement(FeedbackPopover, { id, t, editor, trigger, close, confirm: (feedback) => {
        close()
        // The host can swap the overlay between a render and the click. Never submit from a detached panel.
        if (target.anchor.isConnected && feedbackAnchor(root.current) === target.anchor) confirm(target, feedback)
      } }), target.anchor)
    },
  }
}
