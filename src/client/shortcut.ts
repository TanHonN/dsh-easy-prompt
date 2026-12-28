/**
 * Keyboard bindings for the focused composer. The legacy left + right Shift chord observes
 * the two physical Shift keys without consuming their events.
 *
 * The editor carries `data-composer-input` and
 * the star is mounted inside that editor's `data-composer-card`. The draft list sits beside the
 * card in `data-composer-seat`. These boundaries keep commands in their owning composer.
 *
 * @module dsh-easy-prompt/client/shortcut
 */

import React from 'react'
import { BOTH_SHIFT_SHORTCUT } from '../settings-fields.js'

/** `KeyboardEvent.code` of the two physical Shift keys. */
const LEFT_SHIFT = 'ShiftLeft'
const RIGHT_SHIFT = 'ShiftRight'

/** The host's composer markers (InputBar); see {@link isComposerEvent}. */
const COMPOSER_INPUT = '[data-composer-input="true"]'
const COMPOSER_CARD = '[data-composer-card]'
const COMPOSER_SEAT = '[data-composer-seat]'
/** Fallback for hosts that do not mark the editor but still expose a contenteditable. */
const CONTENT_EDITABLE = '[contenteditable="true"]'

/** A keydown target as a DOM element, without requiring the same realm's `Element` class. */
function asElement(value: EventTarget | null): Element | null {
  const element = value as Element | null
  return element !== null && typeof element === 'object' && typeof element.closest === 'function' ? element : null
}

/**
 * Whether a key event happened in the composer that owns `star`.
 *
 * The star itself also counts, so a star focused by keyboard takes the chord too. Without a star
 * element (tests, or a host that has not mounted the ref yet) the editor marker alone decides;
 * without a card (older hosts) the chord is allowed rather than silently lost.
 *
 * @param target - the key event's target.
 * @param star - the star's root element, or null before it is mounted.
 */
export function isComposerEvent(target: EventTarget | null, star: Element | null): boolean {
  const element = asElement(target)
  if (element === null) return false
  if (star !== null && typeof star.contains === 'function' && star.contains(element)) return true
  const editor = element.closest(COMPOSER_INPUT) ?? element.closest(CONTENT_EDITABLE)
  if (editor === null) return false
  if (star === null || typeof star.closest !== 'function') return true
  const card = star.closest(COMPOSER_CARD)
  if (card !== null) return card.contains(editor)
  const seat = star.closest(COMPOSER_SEAT)
  return seat === null || editor.closest(COMPOSER_SEAT) === seat
}

/** A draft-list command is valid in that list or its corresponding composer editor only. */
export function isDraftListOrComposerEvent(target: EventTarget | null, list: Element | null): boolean {
  const element = asElement(target)
  if (element === null || list === null || list.isConnected === false || element.closest('[inert]') !== null) return false
  if (list.contains(element)) return true
  const seat = list.closest(COMPOSER_SEAT)
  const editor = element.closest('[data-composer-input][contenteditable="true"]')
  return seat !== null && editor?.closest(COMPOSER_SEAT) === seat
}

/** Leave composition and platform text-entry gestures alone, including AltGr. */
export function isShortcutComposition(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229 || event.key === 'Process' || event.key === 'Dead'
    || event.getModifierState?.('AltGraph') === true
}

/** The same recorded string is used for settings and key matching. */
export function shortcutFromKey(event: KeyboardEvent): string | undefined {
  if (isShortcutComposition(event) || !(event.ctrlKey || event.altKey || event.metaKey)) return undefined
  const alphanumeric = /^(?:Key([A-Z])|Digit([0-9]))$/u.exec(event.code)
  const key = event.code === 'BracketLeft' ? '[' : alphanumeric?.[1] ?? alphanumeric?.[2]
  if (key === undefined) return undefined
  return [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.metaKey && 'Meta', event.shiftKey && 'Shift', key]
    .filter(Boolean).join('+')
}

/** Install a binding for one visible, enabled composer action. */
export function useComposerShortcut(
  run: () => void, shortcut: string, enabled: boolean, rootRef: React.RefObject<Element>,
  accepts?: (target: EventTarget | null, root: Element | null) => boolean,
): void {
  const latest = React.useRef(run)
  React.useEffect(() => { latest.current = run }, [run])

  React.useEffect(() => {
    if (!enabled || shortcut === '' || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
    if (shortcut === BOTH_SHIFT_SHORTCUT) return listenForBothShifts(rootRef, () => latest.current(), accepts)
    const onKeyDown = (event: KeyboardEvent): void => {
      const root = rootRef.current
      if (event.defaultPrevented || root === null || root.isConnected === false || shortcutFromKey(event) !== shortcut) return
      const target = asElement(event.target)
      if (target === null || target.closest('[inert]') !== null) return
      if (accepts !== undefined) {
        if (!accepts(target, root)) return
      } else if (!root.contains(target)) {
        const editor = target.closest(COMPOSER_INPUT)
        const card = root.closest(COMPOSER_CARD)
        const seat = card === null ? root.closest(COMPOSER_SEAT) : null
        if (card !== null ? editor?.closest(COMPOSER_CARD) !== card
          : seat === null || editor?.closest(COMPOSER_SEAT) !== seat) return
      }
      event.preventDefault()
      if (!event.repeat) latest.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [shortcut, enabled, rootRef, accepts])
}

/**
 * Run the star's action when the left and right Shift keys are pressed together in the composer.
 *
 * The two keydowns may arrive in either order. The chord fires once per press: holding either
 * Shift does not repeat it, and both must be released before the next chord. A non-Shift key
 * pressed between the two Shifts, or Ctrl/Alt/Meta held with them, cancels the chord. Losing
 * the window or moving focus out of the composer clears the held keys, so a missing keyup can
 * not make a later single Shift look like half of a chord.
 *
 * @param star - ref to the star's root element, used to identify its composer card.
 * @param run - the star's own action.
 * @param accepts - focus boundary for a draft list or the default composer star.
 */
function listenForBothShifts(
  star: React.RefObject<Element>, run: () => void, accepts = isComposerEvent,
): () => void {
  let left = false
  let right = false
  /** The current chord already ran; released only when both Shifts are up. */
  let fired = false
  /** A non-Shift key was pressed while a Shift was down, so this is not the two-key chord. */
  let dirty = false

  const reset = (): void => {
    left = false
    right = false
    fired = false
    dirty = false
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    // An IME owns the keystroke, including any half-chord that preceded it.
    if (isShortcutComposition(event)) {
      reset()
      return
    }
    if (!accepts(event.target, star.current)) {
      // Keys elsewhere must not leave half a chord behind for the next composer visit.
      reset()
      return
    }
    if (event.code === LEFT_SHIFT || event.code === RIGHT_SHIFT) {
      if (event.ctrlKey || event.altKey || event.metaKey) {
        dirty = true
        return
      }
      if (event.code === LEFT_SHIFT) left = true
      else right = true
      if (left && right && !fired && !dirty) {
        fired = true
        run()
      }
      return
    }
    if (left || right) dirty = true
  }

  const onKeyUp = (event: KeyboardEvent): void => {
    if (event.code === LEFT_SHIFT) left = false
    else if (event.code === RIGHT_SHIFT) right = false
    else return
    if (!left && !right) {
      fired = false
      dirty = false
    }
  }

  const onFocusIn = (event: FocusEvent): void => {
    if (!accepts(event.target, star.current)) reset()
  }

  // Losing the editor to a blank area may not fire focusin anywhere, so clear on the way out
  // too; moving focus to the star keeps the chord alive.
  const onFocusOut = (event: FocusEvent): void => {
    if (accepts(event.target, star.current) && !accepts(event.relatedTarget, star.current)) reset()
  }

  window.addEventListener('keydown', onKeyDown, true)
  window.addEventListener('keyup', onKeyUp, true)
  window.addEventListener('focusin', onFocusIn, true)
  window.addEventListener('focusout', onFocusOut, true)
  window.addEventListener('blur', reset)
  return () => {
    window.removeEventListener('keydown', onKeyDown, true)
    window.removeEventListener('keyup', onKeyUp, true)
    window.removeEventListener('focusin', onFocusIn, true)
    window.removeEventListener('focusout', onFocusOut, true)
    window.removeEventListener('blur', reset)
  }
}
