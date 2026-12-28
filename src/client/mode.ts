/**
 * The composer star's hover / press-and-slide interaction that picks an improvement mode.
 *
 * @module dsh-easy-prompt/client/mode
 */

import React from 'react'
import { MODE_VALUES, type Mode } from '../settings-fields.js'
import { modeStateForSession, selectSessionMode, type ModeState } from './mode-state.js'

/**
 * The press-and-slide on the star, and the mode bar it opens. The bar's geometry is shared with
 * styles.ts, so where the bar is placed and how far a slide moves the selection match what is drawn.
 */
export const SLIDE = Object.freeze({
  /** How long a still press on the star takes to open the mode bar, in ms (user decision). */
  holdMs: 300,
  /** Grace period to move from the star to its portaled hover bar before it closes, in ms. */
  hoverCloseMs: 180,
  /**
   * Sideways travel, in CSS pixels, that opens the bar without waiting for the hold: well above
   * the jitter of an ordinary click, so a click never opens it.
   */
  startPx: 16,
  /**
   * Width of one mode's segment on the bar, in CSS pixels, and so the slide that moves the
   * selection by one mode: room for the longest mode name, and a comfortable slide per mode.
   */
  segmentPx: 88,
  /** Height of the bar, in CSS pixels. */
  heightPx: 40,
  /** The bar's frame around its segments (its border included), in CSS pixels. */
  insetPx: 4,
  /** The bar's border width, in CSS pixels; part of {@link SLIDE}.insetPx. */
  borderPx: 1,
  /** Least gap between the bar and the left or right edge of the window, in CSS pixels. */
  edgePx: 8,
  /** Gap between the bar's bottom edge and the star's top edge, in CSS pixels. */
  gapPx: 8,
})

/** The bar's full width, in CSS pixels: the segments and the padding on both sides. */
export const SLIDE_BAR_WIDTH_PX = MODE_VALUES.length * SLIDE.segmentPx + 2 * SLIDE.insetPx

/** `PointerEvent.button` of the main button (left mouse button, touch or pen contact). */
const MAIN_BUTTON = 0

/** `KeyboardEvent.key` that closes the open bar without changing the mode. */
const CANCEL_KEY = 'Escape'

/**
 * Window events that end an open slide wherever the pointer is. The capsule's own handlers miss a
 * release outside it once its pointer capture is gone (a release outside the window, focus moving
 * to the composer when the user types), and the bar then stayed open with nothing to close it.
 */
const WINDOW_EVENT = Object.freeze({ up: 'pointerup', cancel: 'pointercancel', blur: 'blur' })

/**
 * Whether a press has travelled far enough sideways to be a slide rather than a click.
 *
 * @param dx - horizontal travel since the press, in CSS pixels (negative = left).
 * @param dy - vertical travel since the press, in CSS pixels.
 * @returns true from {@link SLIDE}.startPx across, when that is more than the travel up or down.
 */
function isSlide(dx: number, dy: number): boolean {
  const across = Math.abs(dx)
  return across >= SLIDE.startPx && across > Math.abs(dy)
}

/**
 * The mode a slide selects. The bar opens with the starting mode's segment under the press, so
 * the selection moves one mode for each segment of travel, from half a segment on, the same
 * distance either way (`Math.round` would round -0.5 and 0.5 differently).
 *
 * @param start - the mode the star showed when the press began.
 * @param dx - horizontal travel since the press, in CSS pixels (negative = left).
 * @returns the selected mode; travel past either end selects that end (no wrap-around).
 */
export function slideMode(start: Mode, dx: number): Mode {
  const steps = Math.sign(dx) * Math.floor(Math.abs(dx) / SLIDE.segmentPx + 0.5)
  const index = Math.min(Math.max(MODE_VALUES.indexOf(start) + steps, 0), MODE_VALUES.length - 1)
  return MODE_VALUES[index] ?? start
}

/** The open mode bar: what it selects, and where it floats in the window. */
export interface SlideBarView {
  /** How the bar opened: slides select on release; hover previews until a segment is clicked. */
  readonly source: 'slide' | 'hover'
  /** The mode currently selected by the session, before any slide or hover preview. */
  readonly mode: Mode
  readonly selected: Mode
  /** Distance of the bar's left edge from the window's left edge, in CSS pixels. */
  readonly left: number
  /** Distance of the bar's bottom edge from the window's bottom edge, in CSS pixels. */
  readonly bottom: number
  /** The press point's distance from the bar's left edge, in CSS pixels: the bar grows out of it. */
  readonly originX: number
}

/**
 * Where the bar floats: just above the star, with the current mode's segment centred under the
 * pointer, and kept inside the window. It is positioned in the window rather than in the composer,
 * so it covers the page without moving anything.
 *
 * @param start - the current mode when the hover or press opened the bar.
 * @param anchorX - the pointer's distance from the window's left edge, in CSS pixels.
 * @param starTop - the star's top edge, from the window's top edge, in CSS pixels.
 */
function placeBar(start: Mode, anchorX: number, starTop: number): Pick<SlideBarView, 'left' | 'bottom' | 'originX'> {
  const width = typeof window !== 'undefined' && typeof window.innerWidth === 'number' ? window.innerWidth : 0
  const height = typeof window !== 'undefined' && typeof window.innerHeight === 'number' ? window.innerHeight : 0
  const centred = anchorX - SLIDE.insetPx - (MODE_VALUES.indexOf(start) + 0.5) * SLIDE.segmentPx
  // In a window narrower than the bar, the left edge wins: the bar starts at the left margin.
  const left = Math.max(SLIDE.edgePx, Math.min(centred, width - SLIDE_BAR_WIDTH_PX - SLIDE.edgePx))
  return { left, bottom: height - starTop + SLIDE.gapPx, originX: anchorX - left }
}

/** A press on the star that may become a slide. */
interface Press {
  readonly pointerId: number
  readonly x: number
  readonly y: number
  readonly start: Mode
  readonly starTop: number
  /** The star's capsule, which takes the pointer once the bar opens. */
  readonly element: HTMLElement
}

/** Pointer handlers for the star and slide, the click filter, and the hover bar actions. */
export interface ModeSlide {
  readonly handlers: {
    readonly onPointerEnter: (event: React.PointerEvent<HTMLElement>) => void
    readonly onPointerDown: (event: React.PointerEvent<HTMLElement>) => void
    readonly onPointerMove: (event: React.PointerEvent<HTMLElement>) => void
    readonly onPointerLeave: (event: React.PointerEvent<HTMLElement>) => void
    readonly onPointerUp: (event: React.PointerEvent<HTMLElement>) => void
    readonly onPointerCancel: (event: React.PointerEvent<HTMLElement>) => void
    readonly onLostPointerCapture: (event: React.PointerEvent<HTMLElement>) => void
    readonly onContextMenu: (event: React.MouseEvent<HTMLElement>) => void
  }
  /**
   * Whether a click on the star is the tail of a slide and must not improve. True at most once per
   * slide, and only for a pointer click: a keyboard click (`detail` 0) always improves.
   */
  readonly endsSlide: (event: React.MouseEvent) => boolean
  /** Close the mode bar before showing another panel from the star. */
  readonly dismiss: () => void
  /** Pointer handlers/actions for the interactive hover-only mode bar. */
  readonly hover: {
    readonly onPointerEnter: () => void
    readonly onPointerLeave: () => void
    readonly preview: (mode: Mode, pointerType: string, buttons: number) => void
    readonly select: (mode: Mode) => void
  }
  /** The open bar; null while it is closed. */
  readonly bar: SlideBarView | null
}

/**
 * A mouse or hovering pen reveals the mode bar; hovering a segment previews it and clicking selects
 * it. A main-button press opens the same bar after {@link SLIDE}.holdMs or {@link SLIDE}.startPx
 * sideways travel; sliding moves the preview one mode per segment and release saves it. Touch has
 * no hover trigger, so it keeps the hold-and-slide path. Escape or a cancelled pointer closes the
 * bar and keeps the mode. A short press without a slide stays an ordinary click.
 *
 * While switching is unavailable nothing opens, so the star behaves exactly as it did before it
 * could switch: no switch UI appears, and a slide on it must not silently swallow the click.
 */
export function useModeSlide(sessionId?: string): ModeSlide {
  const press = React.useRef<Press | null>(null)
  /** Horizontal travel of the press at its latest move: where a hold opens the selection. */
  const travel = React.useRef(0)
  const holdTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const hoverCloseTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Mirrors `bar !== null` for the handlers, which are made once and must not read stale state. */
  const opened = React.useRef(false)
  const source = React.useRef<'slide' | 'hover' | null>(null)
  const swallow = React.useRef(false)
  const [bar, setBar] = React.useState<SlideBarView | null>(null)

  const fixed = React.useMemo(() => {
    const currentState = (): ModeState => modeStateForSession(sessionId)
    const stopTimers = (): void => {
      if (holdTimer.current !== null) {
        clearTimeout(holdTimer.current)
        holdTimer.current = null
      }
      if (hoverCloseTimer.current !== null) {
        clearTimeout(hoverCloseTimer.current)
        hoverCloseTimer.current = null
      }
    }
    const close = (): void => {
      stopTimers()
      opened.current = false
      source.current = null
      setBar(null)
    }
    const scheduleHoverClose = (): void => {
      if (source.current !== 'hover' || hoverCloseTimer.current !== null) return
      hoverCloseTimer.current = setTimeout(() => {
        hoverCloseTimer.current = null
        if (source.current === 'hover') close()
      }, SLIDE.hoverCloseMs)
    }
    // The capsule keeps the pointer while the bar is open, so the slide goes on over the page and
    // its release still counts. Not at press time: a captured pointer moves the click to the
    // capsule, and an ordinary click would no longer reach the star.
    const capture = (element: HTMLElement, pointerId: number): void => {
      try { element.setPointerCapture(pointerId) } catch { /* the pointer is no longer pressed */ }
    }
    const open = (): void => {
      stopTimers()
      const current = press.current
      if (current === null || opened.current || !currentState().switchable) return
      opened.current = true
      source.current = 'slide'
      capture(current.element, current.pointerId)
      setBar({ source: 'slide', mode: current.start, selected: slideMode(current.start, travel.current), ...placeBar(current.start, current.x, current.starTop) })
    }
    const openHover = (event: React.PointerEvent<HTMLElement>): void => {
      if (!currentState().switchable || (event.pointerType !== 'mouse' && event.pointerType !== 'pen') || event.buttons !== 0 || opened.current) return
      const element = event.currentTarget
      const rect = typeof element.getBoundingClientRect === 'function' ? element.getBoundingClientRect() : null
      const mode = currentState().mode
      const x = rect === null ? event.clientX : rect.left + rect.width / 2
      const top = rect === null ? event.clientY : rect.top
      opened.current = true
      source.current = 'hover'
      setBar({ source: 'hover', mode, selected: mode, ...placeBar(mode, x, top) })
    }
    const ownPointer = (event: Pick<PointerEvent, 'pointerId'>): Press | null => {
      const current = press.current
      return current !== null && event.pointerId === current.pointerId ? current : null
    }
    /** End the press: the bar closes and the mode stays (Esc, a cancelled or lost pointer). */
    const abandon = (): void => {
      press.current = null
      close()
    }
    /**
     * Letting go of the press: on the capsule, or anywhere in the window while the bar is open
     * (see {@link WINDOW_EVENT}). Selects the mode under the release point. Runs once per press:
     * the first of the two deliveries clears it.
     */
    const release = (event: Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY'>): void => {
      const current = ownPointer(event)
      if (current === null) return
      press.current = null
      const wasOpen = opened.current
      close()
      const dx = event.clientX - current.x
      // A quick slide can end before any move opened the bar: the release still selects.
      if (!wasOpen && !(currentState().switchable && isSlide(dx, event.clientY - current.y))) return
      swallow.current = true
      const selected = slideMode(current.start, dx)
      if (selected !== current.start) selectSessionMode(sessionId, selected)
    }
    return {
      handlers: {
        onPointerEnter: (event: React.PointerEvent<HTMLElement>): void => {
          if (hoverCloseTimer.current !== null) {
            clearTimeout(hoverCloseTimer.current)
            hoverCloseTimer.current = null
          }
          openHover(event)
        },
        onPointerDown: (event: React.PointerEvent<HTMLElement>): void => {
          swallow.current = false
          close()
          if (!event.isPrimary || event.button !== MAIN_BUTTON) {
            press.current = null
            return
          }
          const element = event.currentTarget
          const top = typeof element.getBoundingClientRect === 'function' ? element.getBoundingClientRect().top : event.clientY
          press.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, start: currentState().mode, starTop: top, element }
          travel.current = 0
          if (currentState().switchable) holdTimer.current = setTimeout(open, SLIDE.holdMs)
        },
        onPointerMove: (event: React.PointerEvent<HTMLElement>): void => {
          const current = ownPointer(event)
          if (current === null) return
          const dx = event.clientX - current.x
          travel.current = dx
          if (!opened.current) {
            if (isSlide(dx, event.clientY - current.y)) open()
            return
          }
          const selected = slideMode(current.start, dx)
          setBar((view) => view === null || view.selected === selected ? view : { ...view, selected })
        },
        // A press that leaves the star before it slides far enough to open the bar keeps its moves.
        onPointerLeave: (event: React.PointerEvent<HTMLElement>): void => {
          const current = ownPointer(event)
          if (current !== null && currentState().switchable) capture(current.element, current.pointerId)
          else scheduleHoverClose()
        },
        onPointerUp: (event: React.PointerEvent<HTMLElement>): void => { release(event) },
        onPointerCancel: (event: React.PointerEvent<HTMLElement>): void => {
          if (ownPointer(event) === null) return
          abandon()
        },
        // The capsule lost the pointer while the bar was open (the window lost focus, the press
        // ended outside the window): no release will reach the capsule, so the slide ends here,
        // keeping the mode, as a cancelled pointer does. A release that arrives later through the
        // window then finds no press and changes nothing.
        onLostPointerCapture: (event: React.PointerEvent<HTMLElement>): void => {
          if (ownPointer(event) === null || !opened.current) return
          abandon()
        },
        // A long press would otherwise open the browser's context menu (or the touch callout).
        onContextMenu: (event: React.MouseEvent<HTMLElement>): void => {
          if (press.current !== null) event.preventDefault()
        },
      },
      endsSlide: (event: React.MouseEvent): boolean => {
        if (!swallow.current || event.detail === 0) return false
        swallow.current = false
        return true
      },
      hover: {
        onPointerEnter: (): void => {
          if (hoverCloseTimer.current !== null) {
            clearTimeout(hoverCloseTimer.current)
            hoverCloseTimer.current = null
          }
        },
        onPointerLeave: scheduleHoverClose,
        preview: (mode: Mode, pointerType: string, buttons: number): void => {
          if (source.current !== 'hover' || (pointerType !== 'mouse' && pointerType !== 'pen' && pointerType !== 'keyboard') || buttons !== 0) return
          setBar((view) => view === null || view.source !== 'hover' || view.selected === mode ? view : { ...view, selected: mode })
        },
        select: (mode: Mode): void => {
          if (source.current !== 'hover' || !currentState().switchable) return
          selectSessionMode(sessionId, mode)
          close()
        },
      },
      /** Escape: close the bar, keep the mode; the release that follows does nothing. */
      cancel: (): void => {
        if (press.current !== null) {
          swallow.current = true
          abandon()
        } else {
          close()
        }
      },
      release,
      /** A pointer cancelled anywhere in the window: the slide ends, the mode stays. */
      cancelPointer: (event: Pick<PointerEvent, 'pointerId'>): void => {
        if (ownPointer(event) !== null) abandon()
      },
      /** The window lost focus mid-slide (switching apps or windows): end it, keep the mode. */
      blur: (): void => {
        if (press.current !== null) abandon()
        else if (source.current === 'hover') close()
      },
      stopTimers,
    }
  }, [sessionId])

  const isOpen = bar !== null
  React.useEffect(() => {
    if (!isOpen || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
    // Capture phase, and stopped there: the composer must not also act on this Escape.
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== CANCEL_KEY) return
      event.preventDefault()
      event.stopPropagation()
      fixed.cancel()
    }
    // While the bar is open, the slide ends however the pointer is let go, wherever it is: the
    // capsule's own handlers miss a release it no longer holds the capture for (see WINDOW_EVENT).
    // Capture phase, so a release over an element that stops propagation still counts.
    const onUp = (event: PointerEvent): void => { fixed.release(event) }
    const onCancel = (event: PointerEvent): void => { fixed.cancelPointer(event) }
    const onBlur = (): void => { fixed.blur() }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener(WINDOW_EVENT.up, onUp, true)
    window.addEventListener(WINDOW_EVENT.cancel, onCancel, true)
    window.addEventListener(WINDOW_EVENT.blur, onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener(WINDOW_EVENT.up, onUp, true)
      window.removeEventListener(WINDOW_EVENT.cancel, onCancel, true)
      window.removeEventListener(WINDOW_EVENT.blur, onBlur)
    }
  }, [isOpen, fixed])
  React.useEffect(() => fixed.stopTimers, [fixed])

  return { handlers: fixed.handlers, endsSlide: fixed.endsSlide, dismiss: fixed.cancel, hover: fixed.hover, bar }
}
