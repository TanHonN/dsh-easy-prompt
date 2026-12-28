/**
 * Plugin-owned CSS, scoped by a data attribute and torn down with the fiber.
 *
 * ## Material: a plain capsule in the host's own design tokens
 *
 * A click improves; hover, holding or sliding the star opens the mode bar (mode.ts), and at rest only the
 * glyph shows the mode, so the button carries no visible switch, hover expansion, glow or animated
 * light. It reuses the host's `--dsw-alias-*`
 * tokens (border, label, hover background — the same ones the composer toolbar uses)
 * so it follows the page in both themes. The pending-result actions share the plate.
 *
 * `.dsep-root` — the capsule (border + radius)
 *   `.dsep-btn`     — the improve action; the active mode's glyph in `currentColor`
 *   `.dsep-send`    — improve then submit; separated from the star by an inset rule
 *   `.dsep-apply` / `.dsep-divider` / `.dsep-revert` — apply or discard a pending result
 *
 * `.dsep-slide` — the mode bar a press on the star opens, floating in the page body above the star
 *   `.dsep-slide-thumb` — the plate under the selected segment; `.dsep-slide-seg` — one mode
 *
 * `.dsep-onboard` — the first-use window, floating above the composer by the star like the
 * status bubble (same surface, border and shadow tokens)
 *
 * @module dsh-easy-prompt/client/styles
 */

import { SLIDE, SLIDE_BAR_WIDTH_PX } from './mode.js'

export { PLUGIN_ID as STYLE_ATTR } from '../api-routes.js'

/** Hover/press fill for every half of the capsule: the host's interactive hover token. */
const HOVER_BG = 'var(--dsw-alias-interactive-bg-hover)'
/** The star's rim while it holds a draft it can act on: the host's primary business colour. */
const ARMED_RIM = 'var(--dsw-alias-state-business-primary)'
/** Keyboard focus ring: the host's primary business colour. */
const FOCUS_RING = 'inset 0 0 0 2px var(--dsw-alias-state-business-primary)'
/**
 * Floating bubble shadow: the host's level-3 (floating layer) shadow. The fallback is the
 * value the bubble used before it adopted the token, for hosts that do not define it.
 */
const BUBBLE_SHADOW = 'var(--dsw-shadow-lv3,0 4px 14px rgba(0,0,0,.18))'
/** Failure bubble border: the host's error colour at half strength, as the bubble had before. */
const ERROR_BORDER = 'color-mix(in srgb,var(--dsw-alias-state-error-primary) 50%,transparent)'
/** The host's primary button fill and its foreground label colour. */
const PRIMARY_FILL = 'var(--dsw-alias-button-primary-fill,var(--dsw-alias-state-business-primary))'
const PRIMARY_LABEL = 'var(--dsw-alias-label-primary-foreground,#fff)'
/** First-use window width, and its gap from the composer card's right edge (where the star sits). */
const ONBOARD_WIDTH = '300px'
const ONBOARD_INSET = '8px'
/**
 * The mode bar's opening (it grows out of the press point) and the thumb's move between segments:
 * short, so a quick slide is never held up by them.
 */
const SLIDE_OPEN = '160ms cubic-bezier(.2,.8,.2,1) both'
const SLIDE_THUMB_MOVE = '140ms cubic-bezier(.2,.8,.2,1)'
/**
 * The mode bar floats over the whole page, above the composer's own layers and the host's
 * floating menus (whose z-index runs up to the 1200s), as a pointer-held overlay should.
 */
const SLIDE_Z_INDEX = '2000'
/** The bar's padding: its frame less its border (the bar is border-box). */
const SLIDE_PAD_PX = SLIDE.insetPx - SLIDE.borderPx
/** Inspiration cards per row (user decision: two side by side), and below what panel width one column is used. */
export const INSPIRATION_COLUMNS = 2
const INSPIRATION_ONE_COLUMN_BELOW = '420px'
/** A card's least height: two lines of a one-sentence prompt, so the row reads as even boxes. */
const INSPIRATION_CARD_MIN_HEIGHT = '64px'
/** Panel height cap: grows a row per click, then scrolls, so the composer never takes most of the view. */
const INSPIRATION_MAX_HEIGHT = 'min(40vh,360px)'
/**
 * The dock geometry the host's own queue panel uses (dsh-client-ui-conversation): its inset from the
 * card's sides, and how far it tucks under the card's top edge, so both docks line up the same way.
 */
const INSPIRATION_DOCK_INSET = 'var(--dsh-composer-dock-inset,8px)'
const INSPIRATION_TUCK = '3px'
/** The dock panel's top corners: the host's large radius, as on its queue panel. */
const INSPIRATION_RADIUS = 'var(--dsw-radius-lg,12px)'
/** Length of one Inspiration pop/burst; short enough to read the new prompts right away. */
const SPARKLE_POP = '420ms cubic-bezier(.2,.8,.2,1) both'

interface GlyphMotion {
  readonly parts: readonly string[]
  readonly name: string
  readonly timing: string
  readonly frames: string
  readonly extra?: string
}

const SVG_CENTER = ';transform-box:fill-box;transform-origin:center'

function planStroke(kind: 'line' | 'check', row: number, start: number): GlyphMotion {
  const part = `${kind}-${row}`
  const dash = kind === 'line' ? '6.3' : '5.2'
  return {
    parts: [`plan-${part}`], name: `plan-${part}`, timing: '3.6s ease-in-out',
    frames: `0%,${start}%{stroke-dashoffset:${dash};opacity:0}${start + 8}%,100%{stroke-dashoffset:0;opacity:1}`,
  }
}

/** Each part uses its mode's full cycle; stagger within keyframes so every repeat resets together. */
const GLYPH_MOTION: readonly GlyphMotion[] = [
  { parts: ['standard-pen'], name: 'standard-pen', timing: '2.4s ease-in-out', extra: SVG_CENTER,
    frames: '0%,15%{transform:translateY(-6px)}22%{transform:translateY(-4.5px)}31%{transform:translateY(-3.5px)}38%{transform:translateY(-2.2px)}48%,70%{transform:translateY(-1px)}82%,100%{transform:translateY(-6px)}' },
  { parts: ['standard-line-1'], name: 'standard-line-1', timing: '2.4s ease-in-out',
    frames: '0%,4%{stroke-dashoffset:4;opacity:.2}15%,100%{stroke-dashoffset:0;opacity:1}' },
  { parts: ['standard-line-2'], name: 'standard-line-2', timing: '2.4s ease-in-out',
    frames: '0%,20%{stroke-dashoffset:4;opacity:.2}31%,100%{stroke-dashoffset:0;opacity:1}' },
  { parts: ['standard-line-3'], name: 'standard-line-3', timing: '2.4s ease-in-out',
    frames: '0%,37%{stroke-dashoffset:2.8;opacity:.2}48%,100%{stroke-dashoffset:0;opacity:1}' },
  ...[1, 2, 3].flatMap((row, index) => [planStroke('line', row, 1 + index * 10), planStroke('check', row, 43 + index * 10)]),
  { parts: ['argument-pulse-top', 'argument-pulse-bottom'], name: 'argument-flow', timing: '1.8s linear',
    frames: '0%{stroke-dashoffset:10;opacity:0}6%{opacity:1}55%{stroke-dashoffset:-90;opacity:1}62%,100%{stroke-dashoffset:-100;opacity:0}' },
  { parts: ['argument-pulse-link'], name: 'argument-link-flow', timing: '1.8s linear',
    frames: '0%,55%{stroke-dashoffset:36;opacity:0}58%{opacity:1}70%{stroke-dashoffset:-64;opacity:1}76%,100%{stroke-dashoffset:-100;opacity:0}' },
  { parts: ['argument-result'], name: 'argument-result', timing: '1.8s ease-out', extra: SVG_CENTER,
    frames: '0%,70%{fill:transparent;transform:scale(1)}84%,100%{fill:currentColor;transform:scale(1.08)}' },
  { parts: ['argument-result-dot'], name: 'argument-result-dot', timing: '1.8s ease-out',
    frames: '0%,70%{opacity:0}84%,100%{opacity:1}' },
]

const glyphPart = (part: string): string => '.dsep-mode-' + part
const busyGlyphRules = GLYPH_MOTION.map(({ parts, name, timing, extra = '' }) =>
  `${parts.map((part) => `.dsep-root[data-busy="true"] ${glyphPart(part)}`).join(',')}{animation:dsep-${name} ${timing} infinite${extra}}`)
const glyphKeyframes = GLYPH_MOTION.map(({ name, frames }) => `@keyframes dsep-${name}{${frames}}`)
const reducedMotionGlyphs = GLYPH_MOTION.flatMap(({ parts }) => parts.map(glyphPart)).join(',')

interface SidebarGlyphMotion { readonly part: string; readonly name: string; readonly start: number; readonly end: number }
const SIDEBAR_GLYPH_MOTION: readonly SidebarGlyphMotion[] = [
  { part: 'run-line-1', name: 'sidebar-write-line-1', start: 0, end: 18 },
  { part: 'run-line-2', name: 'sidebar-write-line-2', start: 15, end: 33 },
  { part: 'run-line-3', name: 'sidebar-write-line-3', start: 30, end: 48 },
  { part: 'run-arrow-shaft', name: 'sidebar-write-arrow-shaft', start: 43, end: 72 },
  { part: 'run-arrow-head', name: 'sidebar-write-arrow-head', start: 68, end: 86 },
]
const sidebarGlyphRules = SIDEBAR_GLYPH_MOTION.map(({ part, name }) =>
  `.dsep-sidebar-running .dsep-sidebar-${part}{animation:dsep-${name} 2.4s ease-in-out infinite}`)
const sidebarGlyphKeyframes = SIDEBAR_GLYPH_MOTION.map(({ name, start, end }) =>
  `@keyframes dsep-${name}{0%,${String(start)}%{stroke-dashoffset:100;opacity:0}${String(end)}%,100%{stroke-dashoffset:0;opacity:1}}`)
const reducedMotionSidebarGlyphs = SIDEBAR_GLYPH_MOTION.map(({ part }) => `.dsep-sidebar-${part}`).join(',')

export const css = [
  /* ---------- the capsule ---------- */
  '.dsep-root{position:relative;display:inline-flex;align-items:stretch;height:30px;box-sizing:border-box;',
  'border:1px solid var(--dsw-alias-border-l2);border-radius:999px;overflow:hidden;user-select:none;',
  'vertical-align:middle;flex:none;background:transparent;color:var(--dsw-alias-label-secondary);transition:border-color .15s}',
  // A draft the star can act on (refine): a blue rim, so it reads as active in that role too.
  '.dsep-root[data-armed="true"]{border-color:' + ARMED_RIM + '}',

  /* ---------- the improve action ---------- */
  '.dsep-btn,.dsep-send,.dsep-revert,.dsep-apply{display:inline-flex;align-items:center;justify-content:center;gap:5px;',
  'height:100%;box-sizing:border-box;border:0;outline:none;background:transparent;color:inherit;cursor:pointer;',
  'font:inherit;font-size:12px;line-height:1;white-space:nowrap;transition:background-color .15s,color .15s}',
  '.dsep-btn,.dsep-send{flex:none;padding:0}',
  '.dsep-btn{padding:0 12px}',
  '.dsep-root[data-split="true"] .dsep-btn{width:30px;padding:0}',
  '.dsep-send{position:relative;width:24px;color:var(--dsw-alias-label-secondary)}',
  '.dsep-send::before{content:"";position:absolute;left:0;top:7px;bottom:7px;width:1px;',
  'background:var(--dsw-alias-border-l2);pointer-events:none}',
  '.dsep-send-icon{display:block;flex:none}',
  '.dsep-revert,.dsep-apply{padding:0 10px}',
  '.dsep-btn:hover:not(:disabled),.dsep-send:hover:not(:disabled),.dsep-revert:hover,.dsep-apply:hover:not(:disabled){background:' + HOVER_BG + ';color:var(--dsw-alias-label-primary)}',
  '.dsep-btn:focus-visible,.dsep-send:focus-visible,.dsep-revert:focus-visible,.dsep-apply:focus-visible{box-shadow:' + FOCUS_RING + '}',
  '.dsep-btn:disabled,.dsep-send:disabled,.dsep-apply:disabled{cursor:default;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-icon{width:14px;height:14px;flex:none;display:block}',
  '.dsep-capsule-icon{display:block;flex:none}',

  // The star takes horizontal touch slides (the mode bar) and leaves vertical ones to the page.
  // Only the star carries data-mode; the pending-result controls do not switch modes.
  // A long press must not start a text selection or the touch callout either.
  '.dsep-root[data-mode]{touch-action:pan-y;-webkit-touch-callout:none}',

  /* ---------- the mode bar (page body, fixed above the star) ---------- */
  // mode.ts sets left/bottom (kept inside the window) and the transform origin (the trigger point).
  // Slide mode leaves pointer input with the star; hover mode enables buttons in the portaled bar.
  '.dsep-slide{position:fixed;z-index:' + SLIDE_Z_INDEX + ';display:flex;box-sizing:border-box;width:' + String(SLIDE_BAR_WIDTH_PX) + 'px;',
  'height:' + String(SLIDE.heightPx) + 'px;padding:' + String(SLIDE_PAD_PX) + 'px;border:' + String(SLIDE.borderPx) + 'px solid var(--dsw-alias-border-l2);border-radius:999px;',
  'background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base));box-shadow:' + BUBBLE_SHADOW + ';color:var(--dsw-alias-label-secondary);',
  'font-size:12px;line-height:1;pointer-events:none;user-select:none;animation:dsep-slide-in ' + SLIDE_OPEN + '}',
  '.dsep-slide[data-source="hover"]{pointer-events:auto}',
  // Offsets of an absolute child start inside the border, so the padding alone lines the thumb up
  // with the segments.
  '.dsep-slide-thumb{position:absolute;top:' + String(SLIDE_PAD_PX) + 'px;bottom:' + String(SLIDE_PAD_PX) + 'px;left:' + String(SLIDE_PAD_PX) + 'px;',
  'width:' + String(SLIDE.segmentPx) + 'px;border-radius:999px;background:' + HOVER_BG + ';transition:transform ' + SLIDE_THUMB_MOVE + '}',
  '.dsep-slide-seg{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;',
  'width:' + String(SLIDE.segmentPx) + 'px;white-space:nowrap;transition:color .12s;border:0;outline:none;padding:0;margin:0;',
  'background:transparent;color:inherit;font:inherit;appearance:none;cursor:default}',
  '.dsep-slide[data-source="hover"] .dsep-slide-seg{cursor:pointer}',
  '.dsep-slide-seg:focus-visible{box-shadow:' + FOCUS_RING + '}',
  '.dsep-slide-seg[data-selected="true"]{color:var(--dsw-alias-label-primary);font-weight:500}',
  '.dsep-slide-icon{width:14px;height:14px;flex:none;display:block}',

  /* ---------- busy: the primary colour indicates progress and the click cancels ---------- */
  '.dsep-root[data-busy="true"] .dsep-btn{cursor:progress;color:var(--dsw-alias-state-business-primary)}',
  '.dsep-root[data-busy="true"] .dsep-send{cursor:progress;color:var(--dsw-alias-label-secondary)}',
  '.dsep-root[data-send-busy="true"] .dsep-send{color:var(--dsw-alias-state-business-primary)}',
  ...busyGlyphRules,

  /* ---------- sidebar row: one document-and-down-arrow glyph for each refine state ---------- */
  '.dsep-sidebar-activity{display:inline-flex;flex:none;color:var(--dsw-alias-label-secondary,currentColor)}',
  '.dsep-sidebar-activity>svg{display:block;width:12px;height:12px;overflow:visible}',
  '.dsep-sidebar-running{color:var(--dsw-alias-state-business-primary)}',
  '.dsep-sidebar-activity[data-activity="waiting"]{color:var(--dsw-alias-state-warn-primary)}',
  '.dsep-sidebar-activity[data-activity="unread"]{color:var(--dsw-alias-state-success-primary)}',
  '.dsep-sidebar-activity[data-activity="error"]{color:var(--dsw-alias-state-error-primary)}',
  ...sidebarGlyphRules,

  /* ---------- conflicting pending result ---------- */
  '.dsep-divider{width:1px;align-self:stretch;margin:7px 0;background:var(--dsw-alias-border-l2);pointer-events:none}',

  /* ---------- non-modal feedback at the composer card's top edge ---------- */
  '.dsep-feedback{position:absolute;right:0;bottom:var(--dsh-composer-stack-gap,6px);z-index:2;',
  'box-sizing:border-box;width:min(374px,100%);padding:8px 10px 10px;user-select:text;',
  'border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base));',
  'color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.4;box-shadow:' + BUBBLE_SHADOW + ';',
  'animation:dsep-bar-in 160ms cubic-bezier(.2,.8,.2,1) both}',
  '.dsep-feedback-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px}',
  '.dsep-feedback h3{margin:0;font:inherit;font-weight:600}',
  '.dsep-feedback textarea{display:block;box-sizing:border-box;width:100%;resize:none;padding:6px 8px;border:1px solid var(--dsw-alias-border-l2);',
  'border-radius:8px;background:var(--dsw-alias-bg-base);color:inherit;font:inherit;line-height:1.4}',
  '.dsep-feedback-actions{display:flex;justify-content:flex-end;margin-top:7px}',
  '.dsep-feedback button{border:0;border-radius:7px;background:transparent;color:inherit;font:inherit;cursor:pointer}',
  '.dsep-feedback-close{display:grid;place-items:center;width:24px;height:24px;padding:0}',
  '.dsep-feedback-close:hover{background:' + HOVER_BG + '}',
  '.dsep-feedback textarea:focus-visible,.dsep-feedback button:focus-visible{outline:2px solid ' + ARMED_RIM + ';outline-offset:2px}',
  '.dsep-feedback-actions button{padding:4px 10px;background:' + PRIMARY_FILL + ';color:' + PRIMARY_LABEL + '}',
  '.dsep-feedback-actions button:disabled{opacity:.45;cursor:default}',

  /* ---------- status bar ---------- */
  // Rendered in the host's `conversation.input.overlay` anchor: a zero-height box pinned to
  // the composer card's top edge. Positioned absolutely above it, the bubble paints over the
  // transcript inside the sticky composer layer and never changes any element's size.
  '.dsep-bar{position:absolute;left:0;right:0;bottom:var(--dsh-composer-stack-gap,6px);width:fit-content;margin:0 auto;display:flex;align-items:center;gap:8px;',
  'max-width:100%;box-sizing:border-box;padding:5px 10px;',
  'border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base));',
  'font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);box-shadow:' + BUBBLE_SHADOW + '}',
  // Enter slides up and fades in; leave slides down and fades out. Only transform/opacity
  // animate, so the overlay still never changes any element's layout.
  '.dsep-bar[data-state="entering"]{animation:dsep-bar-in 200ms cubic-bezier(.2,.8,.2,1) both}',
  '.dsep-bar[data-state="leaving"]{animation:dsep-bar-out 160ms ease-in both;pointer-events:none}',
  '.dsep-bar[data-kind="error"]{border-color:' + ERROR_BORDER + ';color:var(--dsw-alias-label-primary)}',
  '.dsep-bar-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.dsep-sep{opacity:.4}',
  // Retry on the failure bubble: a compact pill in the same tokens as the composer capsule.
  '.dsep-bar-retry{display:inline-flex;align-items:center;gap:4px;flex:none;height:22px;padding:0 8px;box-sizing:border-box;',
  'border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);',
  'font:inherit;font-size:12px;line-height:1;white-space:nowrap;cursor:pointer;outline:none;transition:background-color .15s,color .15s}',
  '.dsep-bar-retry:hover{background:' + HOVER_BG + ';color:var(--dsw-alias-label-primary)}',
  '.dsep-bar-retry:focus-visible{box-shadow:' + FOCUS_RING + '}',

  /* ---------- settings page: grouped sections and shortcut rows ---------- */
  '.dsep-settings{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;width:100%;box-sizing:border-box}',
  '.dsep-set-section{min-width:0;box-sizing:border-box;padding:14px 16px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-base)}',
  '.dsep-set-section-head{padding:0 0 9px;border-bottom:.5px solid var(--dsw-alias-border-l2)}',
  '.dsep-set-section-title{margin:0;font-size:14px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary)}',
  '.dsep-set-section-hint{margin:2px 0 0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-set-section-body{display:grid;gap:0;min-width:0}',
  '.dsep-set-row{display:flex;align-items:center;justify-content:space-between;gap:16px;min-width:0;padding:12px 0}',
  '.dsep-set-row+.dsep-set-row{border-top:.5px solid var(--dsw-alias-border-l2)}',
  '.dsep-set-text{flex:1;min-width:0}',
  '.dsep-set-label{font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary)}',
  '.dsep-set-hint{margin:2px 0 0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-set-control{flex:none;max-width:60%}',
  // Let the settings panel's width, not the viewport, determine when these fields wrap.
  '.dsep-set-dedicated{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px 12px;padding:12px 0 12px 4px;border-top:.5px solid var(--dsw-alias-border-l2)}',
  '.dsep-set-dedicated>.dsep-set-field{flex:1 1 280px;max-width:420px}',
  '.dsep-set-dedicated>.dsep-set-effort-field{flex-basis:160px;max-width:200px}',
  '.dsep-set-dedicated>.dsep-set-error{flex:0 0 100%}',
  '.dsep-set-field{display:grid;gap:4px;min-width:0}',
  '.dsep-set-select,.dsep-set-number{height:32px;padding:0 8px;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);',
  'background:var(--dsw-alias-bg-base);border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md)}',
  '.dsep-set-select{width:100%;max-width:420px;box-sizing:border-box}',
  '.dsep-set-number{width:72px;box-sizing:border-box}',
  '.dsep-set-number[aria-invalid="true"]{border-color:var(--dsw-alias-state-error-primary)}',
  '.dsep-set-error{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-state-error-primary)}',
  '.dsep-set-link{padding:0;border:0;background:0 0;font:inherit;color:var(--dsw-alias-state-business-primary);cursor:pointer}',
  '.dsep-set-tip{margin-top:4px}',
  '.dsep-set-subgroup+.dsep-set-subgroup{margin-top:12px;padding-top:12px;border-top:.5px solid var(--dsw-alias-border-l2)}',
  '.dsep-set-subgroup-head{padding:0 0 2px}',
  '.dsep-set-subgroup-title{margin:0;font-size:12px;font-weight:600;line-height:18px;color:var(--dsw-alias-label-secondary)}',
  '.dsep-set-subgroup-body{min-width:0}',
  '.dsep-set-shortcut{position:relative;display:grid;grid-template-columns:minmax(8rem,1fr) minmax(0,1fr) auto;align-items:center;gap:12px;min-width:0;padding:9px 10px;',
  'border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-base)}',
  '.dsep-set-shortcut+.dsep-set-shortcut{margin-top:6px}',
  '.dsep-set-shortcut[data-disabled="true"]{background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base))}',
  '.dsep-set-shortcut-label{min-width:0;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary)}',
  '.dsep-set-shortcut-keycaps{display:flex;align-items:center;flex-wrap:wrap;gap:5px;min-width:0;overflow:visible}',
  '.dsep-set-key-group{display:inline-flex;align-items:center;gap:5px;flex:none}',
  '.dsep-set-shortcut-keycaps kbd{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;padding:0 7px;box-sizing:border-box;',
  'border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-sm,4px);background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base));',
  'color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1;white-space:nowrap}',
  '.dsep-set-key-plus{font-size:11px;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-set-shortcut-unset{font-size:12px;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-set-shortcut-actions{display:flex;align-items:center;justify-content:flex-end;gap:6px;min-width:0}',
  '.dsep-set-shortcut-capture{font-size:16px;line-height:1;color:var(--dsw-alias-state-business-primary)}',
  '.dsep-set-shortcut-button,.dsep-set-shortcut-more{min-height:28px;padding:4px 9px;font:inherit;font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary);cursor:pointer;',
  'background:var(--dsw-alias-bg-base);border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md)}',
  '.dsep-set-shortcut-record{min-width:54px}',
  '.dsep-set-shortcut-button:hover:not(:disabled),.dsep-set-shortcut-more:hover:not([aria-disabled="true"]){background:' + HOVER_BG + '}',
  '.dsep-set-shortcut-button:focus-visible,.dsep-set-shortcut-more:focus-visible{outline:none;box-shadow:' + FOCUS_RING + '}',
  '.dsep-set-shortcut-button:disabled{cursor:default;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-set-shortcut[data-disabled="true"] .dsep-set-shortcut-keycaps,.dsep-set-shortcut[data-disabled="true"] .dsep-set-shortcut-unset{opacity:.55}',
  '.dsep-set-shortcut-disabled{grid-column:1/-1;margin-top:-6px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-set-shortcut-status{grid-column:1/-1;min-height:0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-set-shortcut-status:empty{display:none}',
  '.dsep-set-shortcut[data-invalid="true"] .dsep-set-shortcut-status{color:var(--dsw-alias-state-error-primary)}',
  '.dsep-set-shortcut-menu{position:relative;flex:none}',
  '.dsep-set-shortcut-more{display:grid;place-items:center;width:30px;height:28px;padding:0;font-size:18px;line-height:1;list-style:none}',
  '.dsep-set-shortcut-more::-webkit-details-marker{display:none}',
  '.dsep-set-shortcut-more[aria-disabled="true"]{cursor:default;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-set-shortcut-menu-items{position:absolute;z-index:5;top:calc(100% + 4px);right:0;display:grid;gap:2px;min-width:140px;padding:4px;',
  'border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base));',
  'box-shadow:' + BUBBLE_SHADOW + '}',
  '.dsep-set-shortcut-menu-item{min-height:30px;padding:5px 8px;border:0;border-radius:var(--dsw-radius-sm,4px);background:transparent;',
  'color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;text-align:start;cursor:pointer}',
  '.dsep-set-shortcut-menu-item:hover:not(:disabled){background:' + HOVER_BG + '}',
  '.dsep-set-shortcut-menu-item:focus-visible{outline:none;box-shadow:' + FOCUS_RING + '}',
  '.dsep-set-shortcut-menu-item:disabled{cursor:default;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-set-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}',
  '@media (max-width:560px){',
  '.dsep-set-section{padding:12px}',
  '.dsep-set-row{align-items:flex-start;flex-direction:column;gap:8px}',
  '.dsep-set-control{max-width:100%;align-self:stretch}',
  '.dsep-set-control select{max-width:100%}',
  '.dsep-set-shortcut{grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:8px}',
  '.dsep-set-shortcut-label{grid-column:1/-1}',
  '.dsep-set-shortcut-keycaps{grid-column:1}',
  '.dsep-set-shortcut-actions{grid-column:2;gap:4px}',
  '}',

  /* ---------- first-use window (composer overlay, by the star) ---------- */
  // Same anchor as the status bubble, pinned to the right edge where the star sits. It floats over
  // the transcript, so the composer stays free to type in while it shows.
  '.dsep-onboard{position:absolute;right:' + ONBOARD_INSET + ';bottom:var(--dsh-composer-stack-gap,6px);z-index:1;width:' + ONBOARD_WIDTH + ';',
  'max-width:calc(100% - 2 * ' + ONBOARD_INSET + ');box-sizing:border-box;padding:12px 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;',
  'background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base));box-shadow:' + BUBBLE_SHADOW + ';',
  'color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;animation:dsep-bar-in 200ms cubic-bezier(.2,.8,.2,1) both}',
  '.dsep-onboard *{box-sizing:border-box}',
  '.dsep-onboard-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}',
  '.dsep-onboard-title{margin:0;font-size:13px;font-weight:500;line-height:20px;color:var(--dsw-alias-label-primary)}',
  '.dsep-onboard-close{flex:none;display:grid;place-items:center;width:20px;height:20px;padding:0;border:0;border-radius:999px;outline:none;',
  'background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}',
  '.dsep-onboard-close:hover{background:' + HOVER_BG + ';color:var(--dsw-alias-label-primary)}',
  '.dsep-onboard-close-icon{display:block}',
  '.dsep-onboard-text{margin:6px 0 0}',
  '.dsep-onboard-note{color:var(--dsw-alias-label-tertiary)}',
  '.dsep-onboard-modes{margin:6px 0 0;padding:0;list-style:none;display:grid;gap:2px}',
  // The active mode's row is highlighted, so a slide tried while the window is open shows here too.
  '.dsep-onboard-mode{display:flex;align-items:flex-start;gap:8px;padding:4px 6px;border-radius:var(--dsw-radius-md,6px)}',
  '.dsep-onboard-mode[data-active="true"]{background:' + HOVER_BG + ';color:var(--dsw-alias-label-primary)}',
  '.dsep-onboard-icon{flex:none;display:block;width:16px;height:16px;margin-top:1px;color:var(--dsw-alias-label-primary)}',
  '.dsep-onboard-desc{flex:1;min-width:0}',
  '.dsep-onboard-tag{display:inline-block;margin-left:6px;padding:0 6px;border:.5px solid var(--dsw-alias-border-l2);border-radius:999px;',
  'font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}',
  '.dsep-onboard-foot{display:flex;justify-content:flex-end;margin-top:10px}',
  '.dsep-onboard-ok{height:26px;padding:0 12px;border:0;border-radius:999px;outline:none;background:' + PRIMARY_FILL + ';color:' + PRIMARY_LABEL + ';',
  'font:inherit;font-size:12px;font-weight:500;line-height:1;cursor:pointer}',
  '.dsep-onboard-ok:hover{background:var(--dsw-alias-button-primary-hover,' + PRIMARY_FILL + ')}',
  '.dsep-onboard-close:focus-visible,.dsep-onboard-ok:focus-visible{box-shadow:' + FOCUS_RING + '}',

  /* ---------- session draft previews (composer dock) ---------- */
  '.dsep-drafts{position:relative;flex:none;box-sizing:border-box;align-self:center;width:calc(100% - 2 * var(--dsh-composer-side-clearance,16px));',
  'max-width:var(--dsh-composer-card-max-width,100%);margin:0 auto 4px;padding:0 8px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
  '.dsep-drafts-list{display:flex;flex-direction:column;gap:2px;max-height:142px;overflow-y:auto;overscroll-behavior:contain;margin:0;padding:0;list-style:none}',
  '.dsep-draft-row{display:block;min-width:0;border-radius:var(--dsw-radius-sm,4px)}',
  '.dsep-draft-preview{display:flex;align-items:center;width:100%;min-height:28px;box-sizing:border-box;border:0;border-radius:var(--dsw-radius-sm,4px);outline:none;background:transparent;',
  'color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer}',
  '.dsep-draft-preview{min-width:0;padding:4px 8px;text-align:start}',
  '.dsep-draft-text{flex:1;min-width:0;max-height:36px;overflow:hidden;color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}',
  '.dsep-draft-attachment-count{flex:none;min-width:16px;height:16px;margin-inline-start:8px;padding:0 4px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 12%,transparent);color:var(--dsw-alias-label-secondary);font-size:10px;line-height:16px;text-align:center}',
  '.dsep-draft-row[data-empty="true"] .dsep-draft-text,.dsep-draft-preview:disabled .dsep-draft-text{color:var(--dsw-alias-label-tertiary)}',
  '.dsep-draft-preview:hover:not(:disabled){background:' + HOVER_BG + ';color:var(--dsw-alias-label-primary)}',
  '.dsep-draft-preview:focus-visible{box-shadow:' + FOCUS_RING + '}',
  '.dsep-draft-preview:disabled{color:var(--dsw-alias-label-quaternary,var(--dsw-alias-label-tertiary));cursor:default}',
  '@media (max-width:560px){.dsep-drafts{padding:0 4px}}',

  /* ---------- inspiration prompts (composer dock, above the card) ---------- */
  // In the composer's own flow, like the host's message queue (conversation.input.dock): the same
  // width and inset as that queue panel, and tucked under the card's top edge, so it reads as part of
  // the composer. It takes layout space, so it pushes the transcript up instead of covering it.
  // Two prompt cards per row, each click on the star adding a row below; long lists scroll inside.
  '.dsep-inspiration{position:relative;flex:none;box-sizing:border-box;align-self:center;',
  'width:calc(100% - 2 * var(--dsh-composer-side-clearance,16px) - 2 * ' + INSPIRATION_DOCK_INSET + ');',
  'max-width:calc(var(--dsh-composer-card-max-width,100%) - 2 * ' + INSPIRATION_DOCK_INSET + ');',
  'margin:0 auto calc(0px - var(--dsh-composer-stack-gap,6px) - ' + INSPIRATION_TUCK + ');',
  'max-height:' + INSPIRATION_MAX_HEIGHT + ';display:flex;flex-direction:column;padding:10px 10px calc(10px + ' + INSPIRATION_TUCK + ');',
  'border:.5px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));border-bottom:none;border-radius:' + INSPIRATION_RADIUS + ' ' + INSPIRATION_RADIUS + ' 0 0;',
  'background:var(--dsw-specific-menu,var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base)));',
  'color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;animation:dsep-bar-in 200ms cubic-bezier(.2,.8,.2,1) both}',
  '.dsep-inspiration *{box-sizing:border-box}',
  '.dsep-inspiration-head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 2px 8px 4px}',
  '.dsep-inspiration-title{margin:0;font-size:12px;font-weight:500;line-height:18px;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-inspiration-list{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;margin:0;padding:0;list-style:none;',
  'display:grid;grid-template-columns:repeat(' + String(INSPIRATION_COLUMNS) + ',minmax(0,1fr));gap:8px}',
  // One column when the composer is narrower than two readable cards.
  '@container (max-width:' + INSPIRATION_ONE_COLUMN_BELOW + '){.dsep-inspiration-list{grid-template-columns:minmax(0,1fr)}}',
  '.dsep-inspiration{container-type:inline-size}',
  '.dsep-inspiration-item{display:flex;align-items:flex-start;width:100%;height:100%;min-height:' + INSPIRATION_CARD_MIN_HEIGHT + ';padding:10px 12px;',
  'border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,12px);outline:none;background:var(--dsw-alias-bg-base);',
  'color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;text-align:left;overflow-wrap:anywhere;cursor:pointer;',
  'transition:background-color .12s,border-color .12s}',
  '.dsep-inspiration-item:hover{background:' + HOVER_BG + ';border-color:var(--dsw-alias-border-l4,var(--dsw-alias-border-l2))}',
  '.dsep-inspiration-item:focus-visible{box-shadow:' + FOCUS_RING + '}',
  // The note on the left and the button to generate more inspiration on the right.
  '.dsep-inspiration-foot{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;margin:8px 0 0 4px}',
  '.dsep-inspiration-note{margin:0;min-width:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-inspiration-note[data-kind="error"]{color:var(--dsw-alias-state-error-primary)}',
  // Placeholder cards while a row is on the way.
  '.dsep-inspiration-item[data-loading="true"]{cursor:progress;background:' + HOVER_BG + ';border-style:dashed;animation:dsep-inspiration-pulse 1.2s ease-in-out infinite}',
  '@keyframes dsep-inspiration-pulse{0%,100%{opacity:.55}50%{opacity:1}}',

  /* ---------- the More inspiration button's sparkle and burst rays ---------- */
  '.dsep-inspiration-more{flex:none;display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 10px 0 8px;box-sizing:border-box;',
  'border:1px solid var(--dsw-alias-border-l2);border-radius:999px;outline:none;background:transparent;',
  'color:var(--dsw-alias-state-business-primary);font:inherit;font-size:12px;line-height:1;white-space:nowrap;cursor:pointer;transition:background-color .15s}',
  '.dsep-inspiration-more:focus-visible{box-shadow:' + FOCUS_RING + '}',
  '.dsep-inspiration-more:hover:not(:disabled){background:' + HOVER_BG + '}',
  '.dsep-inspiration-more:disabled{cursor:progress}',
  '.dsep-sparkle-glyph{width:16px;height:16px;flex:none;display:block;overflow:visible}',
  // SVG transforms resolve against the 16x16 view box by default, so (8, 8) is the glyph's centre.
  '.dsep-sparkle-star,.dsep-sparkle-rays{transform-origin:8px 8px}',
  '.dsep-sparkle-glyph[data-pop="true"] .dsep-sparkle-star{animation:dsep-sparkle-pop ' + SPARKLE_POP + '}',
  '.dsep-sparkle-glyph[data-pop="true"] .dsep-sparkle-rays{animation:dsep-sparkle-burst ' + SPARKLE_POP + '}',
  // The glyph turns while more inspiration is on the way.
  '.dsep-inspiration-more[data-busy="true"] .dsep-sparkle-glyph{animation:dsep-icon-spin .8s linear infinite}',

  /* ---------- keyframes ---------- */
  '@keyframes dsep-icon-spin{to{transform:rotate(360deg)}}',
  ...sidebarGlyphKeyframes,
  ...glyphKeyframes,
  '@keyframes dsep-slide-in{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}',
  '@keyframes dsep-bar-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}',
  '@keyframes dsep-bar-out{from{opacity:1;transform:none}to{opacity:0;transform:translateY(6px)}}',
  '@keyframes dsep-sparkle-pop{0%{transform:scale(.6)}45%{transform:scale(1.3)}100%{transform:scale(1)}}',
  '@keyframes dsep-sparkle-burst{0%{opacity:0;transform:scale(.4)}45%{opacity:1;transform:scale(1.35)}100%{opacity:1;transform:scale(1)}}',

  /* ---------- motion preferences ---------- */
  '@media (prefers-reduced-motion: reduce){',
  '.dsep-icon,' + reducedMotionGlyphs + ',',
  '.dsep-slide,.dsep-slide-thumb,.dsep-slide-seg,.dsep-btn,.dsep-send,.dsep-revert,.dsep-apply,.dsep-bar,.dsep-bar-retry,.dsep-inspiration-more,.dsep-onboard,',
  '.dsep-root,.dsep-feedback,.dsep-inspiration,.dsep-inspiration-item,.dsep-inspiration-item[data-loading="true"],',
  reducedMotionSidebarGlyphs + ',.dsep-sparkle-glyph,.dsep-sparkle-star,.dsep-sparkle-rays{animation:none!important;transition-duration:.01ms!important}',
  '.dsep-sidebar-running .dsep-sidebar-run-line-1,.dsep-sidebar-running .dsep-sidebar-run-line-2,.dsep-sidebar-running .dsep-sidebar-run-line-3,',
  '.dsep-sidebar-running .dsep-sidebar-run-arrow-shaft,.dsep-sidebar-running .dsep-sidebar-run-arrow-head{stroke-dashoffset:0!important;opacity:1!important}',
  '}',
].join('\n')
