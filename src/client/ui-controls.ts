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
 * arrow for Retry, a double chevron up for Iterate (one more pass), and a cross for closing panels.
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

/** Four-point sparkle outline on a 16x16 grid, centred on (8, 8). */
const SPARKLE_PATH = 'M8 1.2l1.35 3.9a2 2 0 001.25 1.25l3.9 1.35-3.9 1.35a2 2 0 00-1.25 1.25L8 14.8l-1.35-3.9a2 2 0 00-1.25-1.25L1.5 8.3l3.9-1.35A2 2 0 006.65 5.7L8 1.2z'

export type SidebarRefineActivity = 'running' | 'waiting' | 'unread' | 'error'

const SIDEBAR_STROKE_WIDTH = '1.55'
const SIDEBAR_ROWS = [
  { y: '3.3', end: '7.5' },
  { y: '7.5', end: '6.5' },
  { y: '11.7', end: '5.5' },
] as const
const SIDEBAR_ARROW_SHAFT = 'M11.5 2V10.5'
const SIDEBAR_ARROW_HEAD = 'M9.6 8.5L11.5 10.5L13.4 8.5'

function sidebarStroke(className: string, d: string, extra: Record<string, string | number> = {}): React.ReactElement {
  return React.createElement('path', {
    className, d, fill: 'none', stroke: 'currentColor', strokeWidth: SIDEBAR_STROKE_WIDTH,
    strokeLinecap: 'round', strokeLinejoin: 'round', ...extra,
  })
}

function sidebarRunningGlyph(): React.ReactNode[] {
  return [
    ...SIDEBAR_ROWS.flatMap(({ y, end }, index) => [
      sidebarStroke('dsep-sidebar-track', `M1.2 ${y}H${end}`, { opacity: '.28' }),
      sidebarStroke(`dsep-sidebar-run-line-${index + 1}`, `M1.2 ${y}H${end}`, {
        pathLength: '100', strokeDasharray: '100', strokeDashoffset: '100', opacity: '0',
      }),
    ]),
    sidebarStroke('dsep-sidebar-track', SIDEBAR_ARROW_SHAFT, { opacity: '.28' }),
    sidebarStroke('dsep-sidebar-track', SIDEBAR_ARROW_HEAD, { opacity: '.28' }),
    sidebarStroke('dsep-sidebar-run-arrow-shaft', SIDEBAR_ARROW_SHAFT, {
      pathLength: '100', strokeDasharray: '100', strokeDashoffset: '100', opacity: '0',
    }),
    sidebarStroke('dsep-sidebar-run-arrow-head', SIDEBAR_ARROW_HEAD, {
      pathLength: '100', strokeDasharray: '100', strokeDashoffset: '100', opacity: '0',
    }),
  ]
}

function sidebarStaticGlyph(activity: Exclude<SidebarRefineActivity, 'running'>): React.ReactNode[] {
  const lines: React.ReactNode[] = SIDEBAR_ROWS.flatMap(({ y, end }, index) => {
    const className = `dsep-sidebar-static-line-${index + 1}`
    if (activity === 'waiting' && index === 2) {
      return [sidebarStroke(className, `M1.2 ${y}H3.6`),
        React.createElement('circle', { key: 'waiting-dot-1', cx: '4.2', cy: y, r: '.18', fill: 'currentColor' }),
        React.createElement('circle', { key: 'waiting-dot-2', cx: '4.9', cy: y, r: '.18', fill: 'currentColor' }),
        React.createElement('circle', { key: 'waiting-dot-3', cx: '5.6', cy: y, r: '.18', fill: 'currentColor' })]
    }
    if (activity === 'error' && index === 2) {
      return [sidebarStroke(className, `M1.2 ${y}H3.1`), sidebarStroke(className, `M4.2 ${y}H4.8`)]
    }
    return [sidebarStroke(className, `M1.2 ${y}H${end}`)]
  })
  const mark = activity === 'waiting'
    ? [
      sidebarStroke('dsep-sidebar-mark-question', 'M10.5 12.6c.15-.7.7-1.05 1.3-1.05.8 0 1.25.5 1.25 1.2 0 .6-.3.85-.85 1.25-.5.35-.7.6-.7 1.1v.1'),
      React.createElement('circle', { className: 'dsep-sidebar-mark-question-dot', cx: '11.5', cy: '15.25', r: '.22', fill: 'currentColor' }),
    ]
    : activity === 'unread'
      ? [sidebarStroke('dsep-sidebar-mark-check', 'M10.1 13.6l1.3 1.2 2.5-2.7')]
      : [
        sidebarStroke('dsep-sidebar-mark-error', 'M10.35 12.9l2.3 2.3'),
        sidebarStroke('dsep-sidebar-mark-error', 'M12.65 12.9l-2.3 2.3'),
      ]

  return [...lines, sidebarStroke('dsep-sidebar-static-arrow-shaft', SIDEBAR_ARROW_SHAFT),
    sidebarStroke('dsep-sidebar-static-arrow-head', SIDEBAR_ARROW_HEAD), ...mark]
}

/** Same text-and-down-arrow motif for all sidebar statuses; only a running refine animates. */
export function SidebarRefineIcon(activity: SidebarRefineActivity): React.ReactElement {
  const className = `dsep-sidebar-icon dsep-sidebar-${activity}`
  return React.createElement('svg', {
    className, viewBox: '0 0 16 16', 'data-activity-glyph': activity, 'aria-hidden': 'true', focusable: 'false',
  }, ...(activity === 'running' ? sidebarRunningGlyph() : sidebarStaticGlyph(activity)))
}

/** Short burst rays (16x16 grid) on the diagonals between the sparkle's four points. */
const SPARKLE_RAYS_PATH = 'M12.2 3.8L13.6 2.4M3.8 3.8L2.4 2.4M12.2 12.2L13.6 13.6M3.8 12.2L2.4 13.6'
/** Shrinks the sparkle about its centre so the rays fit around it. */
const SPARKLE_STAR_TRANSFORM = 'translate(8 8) scale(.68) translate(-8 -8)'

/**
 * A four-point sparkle with burst rays. `pops` counts clicks: a new count remounts the svg,
 * which replays the pop/burst animation in styles.ts once per click.
 * Used by the More inspiration button.
 * The star sits in its own group because the animation's CSS transform would otherwise
 * replace the path's shrinking transform.
 */
export function SparkleGlyph(pops: number): React.ReactElement {
  return React.createElement('svg', {
    key: pops,
    className: 'dsep-sparkle-glyph',
    viewBox: '0 0 16 16',
    'data-pop': pops > 0 ? 'true' : 'false',
    'aria-hidden': 'true',
    focusable: 'false',
  },
  React.createElement('g', { className: 'dsep-sparkle-star' },
    React.createElement('path', { d: SPARKLE_PATH, transform: SPARKLE_STAR_TRANSFORM, fill: 'currentColor' })),
  React.createElement('path', { className: 'dsep-sparkle-rays', d: SPARKLE_RAYS_PATH, fill: 'none', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round' }),
  )
}

/** Stroke width of the outlined glyphs (16x16 grid). */
const GLYPH_STROKE_WIDTH = '1.2'

/** The empty composer's standalone bulb, replaced by a close mark while its panel is open. */
export function InspirationIcon(open: boolean): React.ReactElement {
  return React.createElement('svg', { className: 'dsep-icon', viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false' },
    React.createElement('path', {
      d: open ? 'm4.5 4.5 7 7m0-7-7 7' : 'M6 11.2v-.7c0-.8-.4-1.4-1-2a4.2 4.2 0 1 1 6 0c-.6.6-1 1.2-1 2v.7H6ZM6.6 13.6h2.8',
      fill: 'none', stroke: 'currentColor', strokeWidth: open ? '1.4' : GLYPH_STROKE_WIDTH, strokeLinecap: 'round', strokeLinejoin: 'round',
    }))
}

const modePath = (className: string, d: string, extra: Record<string, string | number> = {}): React.ReactElement =>
  React.createElement('path', {
    className, d, fill: 'none', stroke: 'currentColor', strokeWidth: GLYPH_STROKE_WIDTH,
    strokeLinecap: 'round', strokeLinejoin: 'round', ...extra,
  })

/**
 * Mode glyph parts stay still when idle. Their classes are deliberately semantic so the busy
 * animation can write the document, complete a plan in two phases, or converge an argument.
 */
function modeGlyph(mode: Mode): React.ReactNode[] {
  if (mode === 'standard') {
    return [
      modePath('dsep-mode-standard-page', 'M3.2 1.5h8v13h-8z'),
      ...[
        ['1', 'M5.3 4.5h4'],
        ['2', 'M5.3 7h4'],
        ['3', 'M5.3 9.5h2.8'],
      ].map(([row, d]) => modePath('dsep-mode-standard-line-' + row, d, { strokeDasharray: row === '3' ? '2.8' : '4' })),
      React.createElement('g', { className: 'dsep-mode-standard-pen' },
        modePath('dsep-mode-standard-pen-body', 'M7.8 10.5l4-4 1.5 1.5-4 4-1.8.3z'),
        React.createElement('path', {
          className: 'dsep-mode-standard-pen-tip', d: 'M7.8 10.5l1.8-.3-.3 1.8z', fill: 'currentColor', stroke: 'none',
        })),
    ]
  }
  if (mode === 'plan') {
    const rows = [
      { row: '1', line: 'M7.2 4.8h6.3', check: 'M2 4.3l1.3 1.4 2.2-2.5' },
      { row: '2', line: 'M7.2 8.5h6.3', check: 'M2 8l1.3 1.4L5.5 7' },
      { row: '3', line: 'M7.2 12.2h6.3', check: 'M2 11.7l1.3 1.4 2.2-2.5' },
    ]
    return rows.flatMap(({ row, line, check }) => [
      modePath('dsep-mode-plan-line-' + row, line, { strokeDasharray: '6.3' }),
      modePath('dsep-mode-plan-check-' + row, check, { strokeWidth: '1.45', strokeDasharray: '5.2' }),
    ])
  }
  const junction = '10.7 8'
  const top = `M4 3.2h2.5L${junction}`
  const bottom = `M4 12.8h2.5L${junction}`
  const link = `M${junction}H12`
  const pulse = (part: string, d: string, dash: string): React.ReactElement =>
    React.createElement('path', { className: `dsep-mode-argument-pulse-${part}`, d, pathLength: '100',
      fill: 'none', stroke: 'currentColor', strokeWidth: '1.8', strokeDasharray: dash, opacity: '0' })
  return [
    modePath('dsep-mode-argument-branch-top', top),
    modePath('dsep-mode-argument-branch-bottom', bottom),
    modePath('dsep-mode-argument-link', link),
    React.createElement('circle', { className: 'dsep-mode-argument-source-top', cx: '2.5', cy: '3.2', r: '1.5', fill: 'none', stroke: 'currentColor', strokeWidth: GLYPH_STROKE_WIDTH }),
    React.createElement('circle', { className: 'dsep-mode-argument-source-bottom', cx: '2.5', cy: '12.8', r: '1.5', fill: 'none', stroke: 'currentColor', strokeWidth: GLYPH_STROKE_WIDTH }),
    pulse('top', top, '10 90'),
    pulse('bottom', bottom, '10 90'),
    pulse('link', link, '36 64'),
    React.createElement('circle', { className: 'dsep-mode-argument-result', cx: '13.5', cy: '8', r: '1.5', fill: 'none', stroke: 'currentColor', strokeWidth: GLYPH_STROKE_WIDTH }),
    React.createElement('circle', { className: 'dsep-mode-argument-result-dot', cx: '13.5', cy: '8', r: '.48', fill: 'currentColor', opacity: '0' }),
  ]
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
    ...modeGlyph(mode),
  )
}

/**
 * Clicks inside the overlay must not reach the composer card around its anchor, whose own click
 * handler (workspace trigger) would also fire.
 */
export const keepInOverlay = (event: React.MouseEvent): void => { event.stopPropagation() }
