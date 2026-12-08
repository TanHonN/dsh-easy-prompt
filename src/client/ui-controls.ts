/** Controls shared by multiple composer views. */
import React from 'react'
import type { Mode } from '../settings-fields.js'

/**
 * Keep a press on the chip from taking focus out of the composer.
 *
 * The host's Lexical setDraft() puts the caret at the end of the new text, but Lexical
 * only applies a selection to the DOM while its contenteditable has focus. A plain
 * button press moved focus onto the chip (and the refine then swaps the star for the
 * Revert | Retry capsule, unmounting the focused button), so the caret ended up outside
 * the input. The host's own toolbar buttons use the same mousedown preventDefault
 * (keepDraftFocus in dsh-client-ui-conversation); click and keyboard activation still work.
 */
export const keepComposerFocus = (event: React.MouseEvent): void => { event.preventDefault() }

/**
 * Stroke paths (12x12 grid) for the small line glyphs: a back-arrow for Revert, a circular
 * arrow for Retry, a double chevron up for Iterate (one more pass), a cross for closing the
 * follow-up panel.
 */
const STROKE_ICON_PATH = {
  revert: 'M4.6 2.2L1.8 5L4.6 7.8M1.8 5H7.4A3 3 0 0 1 7.4 11H5.2',
  retry: 'M10.2 6A4.2 4.2 0 1 1 8.6 2.7M8.9 0.9L9.2 3.2L6.9 3.6',
  iterate: 'M2.8 6.2L6 3L9.2 6.2M2.8 9.6L6 6.4L9.2 9.6',
  close: 'M3 3L9 9M9 3L3 9',
  apply: 'M2.5 6L5 8.5L9.5 4',
} as const

/** Small stroke glyph that inherits the label colour (capsule halves, panel close). */
export function StrokeIcon(className: string, kind: keyof typeof STROKE_ICON_PATH): React.ReactElement {
  return React.createElement('svg', { className, viewBox: '0 0 12 12', width: '12', height: '12', 'aria-hidden': 'true', focusable: 'false' },
    React.createElement('path', { d: STROKE_ICON_PATH[kind], fill: 'none', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round', strokeLinejoin: 'round' }),
  )
}

/** Lucide Send 0.511.0 (ISC, see LICENSE). The plane never animates. */
export function SendIcon(): React.ReactElement {
  return React.createElement('svg', {
    className: 'dsep-send-icon', viewBox: '0 0 24 24', width: '13', height: '13',
    'aria-hidden': 'true', focusable: 'false', fill: 'none', stroke: 'currentColor',
    strokeWidth: '2.35', strokeLinecap: 'round', strokeLinejoin: 'round',
  },
  React.createElement('path', { d: 'M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z' }),
  React.createElement('path', { d: 'm21.854 2.147-10.94 10.939' }))
}

/**
 * One labelled capsule button (Revert, Retry, Iterate, or the failure bubble's Retry). Every one
 * keeps the composer's focus on press.
 */
export function capsuleButton(className: string, icon: keyof typeof STROKE_ICON_PATH, title: string, label: string, onClick: (event: React.MouseEvent) => void, disabled?: boolean): React.ReactElement {
  return React.createElement('button', { type: 'button', className, title, disabled, onMouseDown: keepComposerFocus, onClick }, StrokeIcon('dsep-capsule-icon', icon), label)
}

/** Four-point sparkle outline on a 16x16 grid, centred on (8, 8); the Stardea glyph reuses it. */
const SPARKLE_PATH = 'M8 1.2l1.35 3.9a2 2 0 001.25 1.25l3.9 1.35-3.9 1.35a2 2 0 00-1.25 1.25L8 14.8l-1.35-3.9a2 2 0 00-1.25-1.25L1.5 8.3l3.9-1.35A2 2 0 006.65 5.7L8 1.2z'

/** Short burst rays (16x16 grid) on the diagonals between the Stardea star's four points. */
const STARDEA_RAYS_PATH = 'M12.2 3.8L13.6 2.4M3.8 3.8L2.4 2.4M12.2 12.2L13.6 13.6M3.8 12.2L2.4 13.6'
/** Shrinks the composer sparkle about its centre so the rays fit around it. */
const STARDEA_STAR_TRANSFORM = 'translate(8 8) scale(.68) translate(-8 -8)'

/**
 * The Stardea glyph: a four-point star with burst rays. `pops` counts clicks: a new count
 * remounts the svg, which replays the pop/burst animation in styles.ts once per click.
 * Shared by the follow-up panel's Stardea buttons and the composer star's next-step face.
 * The star sits in its own group because the animation's CSS transform would otherwise
 * replace the path's shrinking transform.
 */
export function StardeaGlyph(pops: number): React.ReactElement {
  return React.createElement('svg', {
    key: pops,
    className: 'dsep-stardea-glyph',
    viewBox: '0 0 16 16',
    'data-pop': pops > 0 ? 'true' : 'false',
    'aria-hidden': 'true',
    focusable: 'false',
  },
  React.createElement('g', { className: 'dsep-stardea-star' },
    React.createElement('path', { d: SPARKLE_PATH, transform: STARDEA_STAR_TRANSFORM, fill: 'currentColor' })),
  React.createElement('path', { className: 'dsep-stardea-rays', d: STARDEA_RAYS_PATH, fill: 'none', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round' }),
  )
}

/** One path of a mode glyph: filled with the text colour, or stroked with it. */
interface GlyphPath {
  readonly d: string
  readonly paint: 'fill' | 'stroke'
  readonly transform?: string
  /** Class of the part a running animation moves (styles.ts); absent on still parts. */
  readonly className?: string
  /**
   * Class of a group drawn around the path, for an animation that must not replace the path's
   * own transform attribute (a CSS transform on the path itself would).
   */
  readonly groupClassName?: string
  /** Normalised path length, so a stroke can be drawn on with a dash of 1 whatever its real length. */
  readonly pathLength?: string
}

/** Stroke width of the outlined glyph parts (16x16 grid), as heavy as the filled parts read at 14px. */
const GLYPH_STROKE_WIDTH = '1.2'

/**
 * The star's glyph per mode, on the same 16x16 grid as the sparkle (user decision):
 * - standard: the original sparkle, unchanged.
 * - detailed: the sparkle stretched into a pen, its lower point on the end of the last
 *   (handwritten) line of a page.
 * - light: a lightning bolt.
 */
const MODE_GLYPH: Readonly<Record<Mode, readonly GlyphPath[]>> = {
  standard: [{ d: SPARKLE_PATH, paint: 'fill' }],
  detailed: [
    // The page with a gap in its right edge where the pen crosses it, and three written lines.
    { d: 'M8.5 9.6V2.5H1.5v12h7v-1.6M3.5 5.5h3M3.5 8h3M3.5 10.5h2.2', paint: 'stroke' },
    // The handwriting stroke the pen is drawing; it ends at the pen's point. While a rewrite runs
    // it is written out again and again (styles.ts).
    { d: 'M3.5 12.6c.8-.7 1.5.6 2.3 0s1.2-.4 1.9-.4', paint: 'stroke', className: 'dsep-glyph-ink', pathLength: '1' },
    // The sparkle, narrowed and lengthened, tilted 40 degrees so its lower point lands at (8, 12).
    // While a rewrite runs it travels along the handwriting stroke (styles.ts).
    { d: SPARKLE_PATH, paint: 'fill', transform: 'translate(11.41 7.94) rotate(40) scale(.42 .78) translate(-8 -8)', groupClassName: 'dsep-glyph-pen' },
  ],
  light: [{ d: 'M9.6 1.2L3.2 9.2h4.1l-1 5.6 6.5-8.1H8.6l1-5.5z', paint: 'fill' }],
}

/**
 * The glyph of one mode in the text colour, so it follows the host theme: the composer star and
 * the first-use window's mode list draw the same icons.
 *
 * @param className - the svg's class.
 * @param mode - whose glyph.
 */
export function ModeIcon(className: string, mode: Mode): React.ReactElement {
  return React.createElement('svg', { className, viewBox: '0 0 16 16', 'data-mode': mode, 'aria-hidden': 'true', focusable: 'false' },
    ...MODE_GLYPH[mode].map((part, index) => {
      const shape = { d: part.d, transform: part.transform, className: part.className, pathLength: part.pathLength }
      const path = React.createElement('path', part.paint === 'fill'
        ? { key: index, ...shape, fill: 'currentColor' }
        : { key: index, ...shape, fill: 'none', stroke: 'currentColor', strokeWidth: GLYPH_STROKE_WIDTH, strokeLinecap: 'round', strokeLinejoin: 'round' })
      return part.groupClassName !== undefined ? React.createElement('g', { key: index, className: part.groupClassName }, path) : path
    }),
  )
}

/**
 * Clicks inside the overlay must not reach the composer card around its anchor, whose own click
 * handler (workspace trigger) would also fire.
 */
export const keepInOverlay = (event: React.MouseEvent): void => { event.stopPropagation() }
