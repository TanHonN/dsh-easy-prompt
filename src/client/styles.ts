/**
 * Plugin-owned CSS, scoped by a data attribute and torn down with the fiber.
 *
 * ## Material: a plain capsule in the host's own design tokens
 *
 * A click improves; holding or sliding the star opens the mode bar (mode.ts), and at rest only the
 * glyph shows the mode, so the button carries no visible switch, hover expansion, glow or animated
 * light. It reuses the host's `--dsw-alias-*`
 * tokens (border, label, hover background — the same ones the composer toolbar uses)
 * so it follows the page in both themes. The Revert | Retry capsule shares the plate.
 *
 * `.dsep-root` — the capsule (border + radius)
 *   `.dsep-btn`     — the improve action; the active mode's glyph in `currentColor`
 *   `.dsep-send`    — improve then submit; separated from the star by an inset rule
 *   `.dsep-revert` / `.dsep-divider` / `.dsep-retry` / `.dsep-iterate` — the refined state's three segments
 *
 * `.dsep-slide` — the mode bar a press on the star opens, floating in the page body above the star
 *   `.dsep-slide-thumb` — the plate under the selected segment; `.dsep-slide-seg` — one mode
 *
 * `.dsep-onboard` — the first-use window, floating above the composer by the star like the
 * status bubble (same surface, border and shadow tokens)
 *
 * `.dsep-ask` — the follow-up panel in the composer seat, framed like the host's own
 * question card (same seat padding, card radius, surface and elevation tokens)
 *   `.dsep-ask-original` — the draft being refined, read-only and scrollable
 *   `.dsep-ask-q` — one question: `.dsep-completion` (pop/burst on click), `.dsep-candidate-answer` checkboxes,
 *   `.dsep-ask-error` (last Completion note), `.dsep-ask-own` (own words)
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
/**
 * Follow-up panel surface: the tokens the host's question card uses, so the panel reads as
 * the same kind of seat takeover. Fallbacks cover hosts without the newer tokens.
 */
const PANEL_BG = 'var(--dsw-specific-input-major,var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base)))'
const PANEL_SHADOW = 'var(--dsw-elevation-panel,' + BUBBLE_SHADOW + ')'
const PANEL_RADIUS = 'var(--dsw-radius-xl,16px)'
/** Panel height cap: the host question card's, so the transcript above stays visible. */
const PANEL_MAX_HEIGHT = 'min(60vh,520px)'
/** Submit: the host's primary button fill and its foreground label colour. */
const PRIMARY_FILL = 'var(--dsw-alias-button-primary-fill,var(--dsw-alias-state-business-primary))'
const PRIMARY_LABEL = 'var(--dsw-alias-label-primary-foreground,#fff)'
/** Outline focus ring for elements whose inset ring would be hidden (checkboxes, text fields). */
const FOCUS_OUTLINE = '2px solid var(--dsw-alias-state-business-primary)'
/** The original draft block's height cap (about five lines); longer drafts scroll inside it. */
const ORIGINAL_MAX_HEIGHT = '110px'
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
/**
 * One written line of the Detailed glyph while a rewrite runs: unhurried, like handwriting, and
 * slower than the other modes' loops.
 */
const PEN_WRITE = '1.4s ease-in-out infinite'
/** One strike of the Light glyph while a rewrite runs: a fast flash, then a short pause. */
const BOLT_STRIKE = '.9s ease-out infinite'
/**
 * The Inspiration rays on the star while the composer is empty, and the X they close into while the
 * prompts panel is open (user decision). Each ray is one arm drawn from the glyph's centre
 * (8, 8) to a corner tip, on the 16x16 glyph grid, and only a dash of it shows: a short dash near
 * the tip for a ray, a longer one from the centre for an arm of the X. A dash transition (supported
 * by every engine, unlike a path-shape transition) slides each ray inwards into its arm.
 */
export const INSPIRATION_RAYS = Object.freeze({
  /** Where each arm ends: the corner tips of the Inspiration glyph's rays. */
  tips: Object.freeze([[13.6, 2.4], [2.4, 2.4], [13.6, 13.6], [2.4, 13.6]] as const),
  centre: 8,
  /** A ray: where its dash starts along the arm, and its length (the Inspiration glyph's rays). */
  rayStart: 5.94,
  rayLength: 1.98,
  /** An arm of the X: its length from the centre (an X about as wide as the panel's close icon). */
  crossLength: 3.6,
  /** A gap longer than any arm, so one dash shows per arm. */
  gap: 99,
  /** Ray stroke width (glyph units), drawn on a box larger than the icon: about the mode glyph's weight. */
  strokeWidth: 1,
})
/**
 * The ray layer's box: larger than the 14px mode glyph, so the rays sit outside it (they would
 * cross the Detailed page glyph's corner otherwise); the X it closes into stays icon-sized.
 */
const INSPIRATION_RAYS_BOX = '22px'
/** The icon fading out and the rays closing into an X (and back). */
const INSPIRATION_RAYS_MORPH = '260ms cubic-bezier(.2,.8,.2,1)'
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
/** Length of one Inspiration pop/burst; short enough to never delay reading the new candidate answers. */
const SPARKLE_POP = '420ms cubic-bezier(.2,.8,.2,1) both'

export const css = [
  /* ---------- the capsule ---------- */
  '.dsep-root{position:relative;display:inline-flex;align-items:stretch;height:30px;box-sizing:border-box;',
  'border:1px solid var(--dsw-alias-border-l2);border-radius:999px;overflow:hidden;user-select:none;',
  'vertical-align:middle;flex:none;background:transparent;color:var(--dsw-alias-label-secondary);transition:border-color .15s}',
  // A draft the star can act on (refine): a blue rim, so it reads as active in that role too.
  '.dsep-root[data-armed="true"]{border-color:' + ARMED_RIM + '}',

  /* ---------- the improve action ---------- */
  '.dsep-btn,.dsep-send,.dsep-revert,.dsep-retry,.dsep-iterate,.dsep-apply{display:inline-flex;align-items:center;justify-content:center;gap:5px;',
  'height:100%;box-sizing:border-box;border:0;outline:none;background:transparent;color:inherit;cursor:pointer;',
  'font:inherit;font-size:12px;line-height:1;white-space:nowrap;transition:background-color .15s,color .15s}',
  '.dsep-btn,.dsep-send{flex:none;padding:0}',
  '.dsep-btn{padding:0 12px}',
  '.dsep-root[data-split="true"] .dsep-btn{width:30px;padding:0}',
  '.dsep-send{position:relative;width:24px;color:var(--dsw-alias-label-secondary)}',
  '.dsep-send::before{content:"";position:absolute;left:0;top:7px;bottom:7px;width:1px;',
  'background:var(--dsw-alias-border-l2);pointer-events:none}',
  '.dsep-send-icon{display:block;flex:none}',
  '.dsep-revert,.dsep-retry,.dsep-iterate,.dsep-apply{padding:0 10px}',
  '.dsep-btn:hover:not(:disabled),.dsep-send:hover:not(:disabled),.dsep-revert:hover,.dsep-retry:hover,.dsep-iterate:hover,.dsep-apply:hover:not(:disabled){background:' + HOVER_BG + ';color:var(--dsw-alias-label-primary)}',
  '.dsep-btn:focus-visible,.dsep-send:focus-visible,.dsep-revert:focus-visible,.dsep-retry:focus-visible,.dsep-iterate:focus-visible,.dsep-apply:focus-visible{box-shadow:' + FOCUS_RING + '}',
  '.dsep-btn:disabled,.dsep-send:disabled,.dsep-apply:disabled{cursor:default;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-icon{width:14px;height:14px;flex:none;display:block}',
  '.dsep-capsule-icon{display:block;flex:none}',

  /* ---------- empty composer: inspiration rays around the mode glyph; an X while the prompts are open ---------- */
  // The ray layer is always mounted, so appearing and closing into an X are transitions. It is hidden
  // unless the composer is empty (data-inspiration), so a draft shows the star exactly as before.
  '.dsep-btn{position:relative}',
  '.dsep-rays{position:absolute;left:50%;top:50%;width:' + INSPIRATION_RAYS_BOX + ';height:' + INSPIRATION_RAYS_BOX + ';',
  'transform:translate(-50%,-50%);overflow:visible;pointer-events:none;opacity:0;transition:opacity ' + INSPIRATION_RAYS_MORPH + '}',
  '.dsep-ray{stroke-dasharray:' + String(INSPIRATION_RAYS.rayLength) + ' ' + String(INSPIRATION_RAYS.gap) + ';stroke-dashoffset:' + String(-INSPIRATION_RAYS.rayStart) + ';',
  'transition:stroke-dasharray ' + INSPIRATION_RAYS_MORPH + ',stroke-dashoffset ' + INSPIRATION_RAYS_MORPH + '}',
  '.dsep-root[data-inspiration] .dsep-rays{opacity:1}',
  '.dsep-icon{transition:opacity ' + INSPIRATION_RAYS_MORPH + ',transform ' + INSPIRATION_RAYS_MORPH + '}',
  // Open: the mode glyph fades out and the rays slide in and lengthen into the arms of an X.
  '.dsep-root[data-inspiration="open"] .dsep-icon{opacity:0;transform:scale(.6)}',
  '.dsep-root[data-inspiration="open"] .dsep-ray{stroke-dasharray:' + String(INSPIRATION_RAYS.crossLength) + ' ' + String(INSPIRATION_RAYS.gap) + ';stroke-dashoffset:0}',

  // The star takes horizontal touch slides (the mode bar) and leaves vertical ones to the page.
  // Only the star carries data-mode; the Revert | Retry capsule does not switch modes.
  // A long press must not start a text selection or the touch callout either.
  '.dsep-root[data-mode]{touch-action:pan-y;-webkit-touch-callout:none}',

  /* ---------- the mode bar (page body, fixed above the star) ---------- */
  // mode.ts sets left/bottom (kept inside the window) and the transform origin (the press point).
  // It takes no pointer input: the star holds the pointer while it is open.
  '.dsep-slide{position:fixed;z-index:' + SLIDE_Z_INDEX + ';display:flex;box-sizing:border-box;width:' + String(SLIDE_BAR_WIDTH_PX) + 'px;',
  'height:' + String(SLIDE.heightPx) + 'px;padding:' + String(SLIDE_PAD_PX) + 'px;border:' + String(SLIDE.borderPx) + 'px solid var(--dsw-alias-border-l2);border-radius:999px;',
  'background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base));box-shadow:' + BUBBLE_SHADOW + ';color:var(--dsw-alias-label-secondary);',
  'font-size:12px;line-height:1;pointer-events:none;user-select:none;animation:dsep-slide-in ' + SLIDE_OPEN + '}',
  // Offsets of an absolute child start inside the border, so the padding alone lines the thumb up
  // with the segments.
  '.dsep-slide-thumb{position:absolute;top:' + String(SLIDE_PAD_PX) + 'px;bottom:' + String(SLIDE_PAD_PX) + 'px;left:' + String(SLIDE_PAD_PX) + 'px;',
  'width:' + String(SLIDE.segmentPx) + 'px;border-radius:999px;background:' + HOVER_BG + ';transition:transform ' + SLIDE_THUMB_MOVE + '}',
  '.dsep-slide-seg{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;',
  'width:' + String(SLIDE.segmentPx) + 'px;white-space:nowrap;transition:color .12s}',
  '.dsep-slide-seg[data-selected="true"]{color:var(--dsw-alias-label-primary);font-weight:500}',
  '.dsep-slide-icon{width:14px;height:14px;flex:none;display:block}',

  /* ---------- busy: the click cancels; the glyph runs its mode's animation, so the wait is visible ---------- */
  '.dsep-root[data-busy="true"] .dsep-btn{cursor:progress;color:var(--dsw-alias-state-business-primary)}',
  '.dsep-root[data-busy="true"] .dsep-send{cursor:progress;color:var(--dsw-alias-label-secondary)}',
  '.dsep-root[data-send-busy="true"] .dsep-send{color:var(--dsw-alias-state-business-primary)}',
  // Standard: the sparkle spins, as before.
  '.dsep-root[data-busy="true"] .dsep-icon[data-mode="standard"]{animation:dsep-icon-spin .8s linear infinite}',
  // Detailed: the pen writes its line over and over. The ink is drawn on (a dash of the whole,
  // normalised length sliding into view) while the pen travels along it in step, then the line
  // fades and the pen goes back to the line's start. Same duration for both, so they stay in step.
  '.dsep-root[data-busy="true"] .dsep-glyph-ink{stroke-dasharray:1;animation:dsep-ink-draw ' + PEN_WRITE + '}',
  '.dsep-root[data-busy="true"] .dsep-glyph-pen{animation:dsep-pen-write ' + PEN_WRITE + '}',
  // Light: the bolt strikes — a quick double flash with a jolt in size, then a dim pause.
  '.dsep-root[data-busy="true"] .dsep-icon[data-mode="light"]{animation:dsep-bolt-strike ' + BOLT_STRIKE + '}',

  /* ---------- sidebar row: fixed icon size for running, waiting and unread ---------- */
  '.dsep-sidebar-activity{display:inline-flex;flex:none;color:var(--dsw-alias-label-secondary,currentColor)}',
  '.dsep-sidebar-activity>svg{display:block;width:12px;height:12px}',
  '.dsep-sidebar-sparkle{animation:dsep-icon-spin .8s linear infinite}',
  '.dsep-sidebar-activity[data-activity="waiting"]{color:var(--dsw-alias-state-warn-primary)}',
  '.dsep-sidebar-activity[data-activity="unread"]{color:var(--dsw-alias-state-success-primary)}',

  /* ---------- refined: the Revert | Retry | Iterate segments ---------- */
  '.dsep-divider{width:1px;align-self:stretch;margin:7px 0;background:var(--dsw-alias-border-l2);pointer-events:none}',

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
  '.dsep-set-dedicated{display:grid;gap:10px;padding:12px 0 12px 4px;border-top:.5px solid var(--dsw-alias-border-l2)}',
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
  '.dsep-drafts-head{display:flex;align-items:center;min-height:20px;padding:0 4px 2px}',
  '.dsep-drafts-title{color:var(--dsw-alias-label-tertiary);font-size:11px;font-weight:500}',
  '.dsep-drafts-list{display:flex;flex-direction:column;gap:2px;max-height:142px;overflow-y:auto;overscroll-behavior:contain;margin:0;padding:0;list-style:none}',
  '.dsep-draft-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;min-width:0;padding:3px 4px;border-left:2px solid transparent;border-radius:var(--dsw-radius-sm,4px)}',
  '.dsep-draft-row[data-active="true"]{border-left-color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-bg-l1,var(--dsw-alias-bg-base))}',
  '.dsep-draft-preview{display:flex;align-items:center;gap:7px;min-width:0}',
  '.dsep-draft-index{flex:none;width:14px;color:var(--dsw-alias-label-tertiary);font-size:11px;text-align:center}',
  '.dsep-draft-text{min-width:0;max-height:36px;overflow:hidden;color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}',
  '.dsep-draft-row[data-empty="true"] .dsep-draft-text{color:var(--dsw-alias-label-tertiary);font-style:italic}',
  '.dsep-draft-active{flex:none;color:var(--dsw-alias-state-business-primary);font-size:10px;white-space:nowrap}',
  '.dsep-draft-actions{display:flex;align-items:center;justify-content:flex-end;gap:2px}',
  '.dsep-draft-action{flex:none;min-height:26px;padding:3px 5px;border:0;border-radius:var(--dsw-radius-sm,4px);outline:none;background:transparent;',
  'color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:16px;white-space:nowrap;cursor:pointer}',
  '.dsep-draft-action:hover:not(:disabled){background:' + HOVER_BG + ';color:var(--dsw-alias-label-primary)}',
  '.dsep-draft-action:focus-visible{box-shadow:' + FOCUS_RING + '}',
  '.dsep-draft-action:disabled{color:var(--dsw-alias-label-quaternary,var(--dsw-alias-label-tertiary));cursor:default}',
  '@media (max-width:560px){.dsep-drafts{padding:0 4px}.dsep-draft-row{grid-template-columns:minmax(0,1fr);gap:2px}.dsep-draft-actions{justify-content:flex-end}.dsep-draft-action{min-height:24px}}',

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
  // The note on the left, the Completion "more" button on the right (the follow-up panel's Completion style).
  '.dsep-inspiration-foot{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;margin:8px 0 0 4px}',
  '.dsep-inspiration-note{margin:0;min-width:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-inspiration-note[data-kind="error"]{color:var(--dsw-alias-state-error-primary)}',
  // Placeholder cards while a row is on the way.
  '.dsep-inspiration-item[data-loading="true"]{cursor:progress;background:' + HOVER_BG + ';border-style:dashed;animation:dsep-inspiration-pulse 1.2s ease-in-out infinite}',
  '@keyframes dsep-inspiration-pulse{0%,100%{opacity:.55}50%{opacity:1}}',

  /* ---------- follow-up panel (composer seat) ---------- */
  // Same seat frame as the host's question card, so swapping the composer for the panel
  // does not shift the column.
  '.dsep-ask{display:flex;justify-content:center;padding:6px calc(var(--dsh-composer-side-clearance,16px) + 16px) 10px}',
  '.dsep-ask-card{width:100%;max-width:var(--dsh-chat-content-width,100%);max-height:' + PANEL_MAX_HEIGHT + ';display:flex;flex-direction:column;',
  'box-sizing:border-box;overflow:hidden;outline:none;border-radius:' + PANEL_RADIUS + ';background:' + PANEL_BG + ';box-shadow:' + PANEL_SHADOW + ';',
  'color:var(--dsw-alias-label-primary);font-size:14px;line-height:22px}',
  '.dsep-ask-card *{box-sizing:border-box}',
  '.dsep-ask-head{flex:none;display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:16px 16px 8px 20px}',
  '.dsep-ask-title{margin:0;font-size:15px;font-weight:500;line-height:22px}',
  '.dsep-ask-close{flex:none;display:grid;place-items:center;width:24px;height:24px;padding:0;border:0;border-radius:999px;outline:none;',
  'background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}',
  '.dsep-ask-close:hover{background:' + HOVER_BG + ';color:var(--dsw-alias-label-primary)}',
  '.dsep-ask-close-icon{display:block}',
  '.dsep-ask-body{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:12px;padding:0 20px 4px}',
  '.dsep-ask-label{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-ask-original{flex:none;max-height:' + ORIGINAL_MAX_HEIGHT + ';overflow-y:auto;margin-top:-8px;padding:8px 12px;white-space:pre-wrap;overflow-wrap:anywhere;',
  'font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-base);',
  'border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);outline:none}',
  '.dsep-ask-q{flex:none;display:flex;flex-direction:column;gap:6px;padding-top:12px;border-top:.5px solid var(--dsw-alias-border-l2)}',
  '.dsep-ask-q-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}',
  '.dsep-ask-q-text{margin:0;flex:1;min-width:0;font-weight:500;overflow-wrap:anywhere}',
  '.dsep-candidate-answers{display:flex;flex-direction:column;gap:1px}',
  '.dsep-candidate-answer{display:flex;align-items:flex-start;gap:8px;padding:6px 8px;border-radius:var(--dsw-radius-md);cursor:pointer;transition:background-color .12s}',
  '.dsep-candidate-answer:hover{background:' + HOVER_BG + '}',
  '.dsep-candidate-answer-check{flex:none;width:14px;height:14px;margin:4px 0 0;accent-color:var(--dsw-alias-state-business-primary);cursor:pointer}',
  '.dsep-candidate-answer-text{flex:1;min-width:0;overflow-wrap:anywhere}',
  '.dsep-candidate-answer-source{flex:none;padding:0 6px;border:.5px solid var(--dsw-alias-border-l2);border-radius:999px;',
  'font-size:11px;line-height:18px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}',
  '.dsep-ask-error{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}',
  '.dsep-ask-error[data-kind="error"]{color:var(--dsw-alias-state-error-primary)}',
  '.dsep-ask-own{display:block;width:100%;min-height:44px;resize:vertical;padding:8px 12px;font:inherit;font-size:14px;line-height:22px;',
  'color:var(--dsw-alias-label-primary);caret-color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-bg-base);',
  'border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);outline:none}',
  '.dsep-ask-own::placeholder{color:var(--dsw-alias-label-tertiary)}',
  '.dsep-ask-own:focus{border-color:var(--dsw-alias-state-business-primary)}',
  '.dsep-ask-foot{flex:none;display:flex;justify-content:flex-end;gap:8px;padding:10px 16px 14px}',
  '.dsep-ask-btn{height:30px;padding:0 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;outline:none;',
  'background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:1;cursor:pointer;transition:background-color .15s,color .15s}',
  '.dsep-ask-skip:hover{background:' + HOVER_BG + ';color:var(--dsw-alias-label-primary)}',
  '.dsep-ask-submit{border-color:transparent;background:' + PRIMARY_FILL + ';color:' + PRIMARY_LABEL + ';font-weight:500}',
  '.dsep-ask-submit:hover{background:var(--dsw-alias-button-primary-hover,' + PRIMARY_FILL + ')}',
  '.dsep-ask-close:focus-visible,.dsep-ask-btn:focus-visible,.dsep-completion:focus-visible,.dsep-inspiration-more:focus-visible{box-shadow:' + FOCUS_RING + '}',
  '.dsep-ask-original:focus-visible,.dsep-candidate-answer-check:focus-visible,.dsep-ask-card:focus-visible{outline:' + FOCUS_OUTLINE + ';outline-offset:2px}',
  '.dsep-ask-card:focus-visible{outline-offset:-2px}',

  /* ---------- the Completion and Inspiration buttons share a star glyph with burst rays that pops on every click ---------- */
  '.dsep-completion,.dsep-inspiration-more{flex:none;display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 10px 0 8px;box-sizing:border-box;',
  'border:1px solid var(--dsw-alias-border-l2);border-radius:999px;outline:none;background:transparent;',
  'color:var(--dsw-alias-state-business-primary);font:inherit;font-size:12px;line-height:1;white-space:nowrap;cursor:pointer;transition:background-color .15s}',
  '.dsep-completion:hover:not(:disabled),.dsep-inspiration-more:hover:not(:disabled){background:' + HOVER_BG + '}',
  '.dsep-completion:disabled,.dsep-inspiration-more:disabled{cursor:progress}',
  '.dsep-sparkle-glyph{width:16px;height:16px;flex:none;display:block;overflow:visible}',
  // SVG transforms resolve against the 16x16 view box by default, so (8, 8) is the glyph's centre.
  '.dsep-sparkle-star,.dsep-sparkle-rays{transform-origin:8px 8px}',
  '.dsep-sparkle-glyph[data-pop="true"] .dsep-sparkle-star{animation:dsep-sparkle-pop ' + SPARKLE_POP + '}',
  '.dsep-sparkle-glyph[data-pop="true"] .dsep-sparkle-rays{animation:dsep-sparkle-burst ' + SPARKLE_POP + '}',
  // While candidate answers are on the way, the glyph turns like the composer star does while busy.
  '.dsep-completion[data-busy="true"] .dsep-sparkle-glyph,.dsep-inspiration-more[data-busy="true"] .dsep-sparkle-glyph{animation:dsep-icon-spin .8s linear infinite}',

  /* ---------- keyframes ---------- */
  '@keyframes dsep-icon-spin{to{transform:rotate(360deg)}}',
  // The pen's point (8, 12) starts on the ink line's start (3.5, 12.6) and follows its wave to the
  // line's end (7.7, 12.2), next to where the pen rests (16x16 glyph units).
  '@keyframes dsep-pen-write{0%{transform:translate(-4.5px,.6px)}18%{transform:translate(-3.5px,0)}36%{transform:translate(-2.3px,.6px)}',
  '54%{transform:translate(-1.2px,.1px)}72%,86%{transform:translate(0,0)}100%{transform:translate(-4.5px,.6px)}}',
  '@keyframes dsep-ink-draw{0%{stroke-dashoffset:1;opacity:1}72%{stroke-dashoffset:0;opacity:1}86%{stroke-dashoffset:0;opacity:1}100%{stroke-dashoffset:0;opacity:0}}',
  // No glow: the capsule stays free of glow effects (see the header); the flash is opacity and size.
  '@keyframes dsep-bolt-strike{0%{opacity:.35;transform:scale(.9)}6%{opacity:1;transform:scale(1.18)}',
  '12%{opacity:.3;transform:scale(1)}18%{opacity:1;transform:scale(1.1)}40%{opacity:1;transform:scale(1)}100%{opacity:.35;transform:scale(.9)}}',
  '@keyframes dsep-slide-in{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}',
  '@keyframes dsep-bar-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}',
  '@keyframes dsep-bar-out{from{opacity:1;transform:none}to{opacity:0;transform:translateY(6px)}}',
  '@keyframes dsep-sparkle-pop{0%{transform:scale(.6)}45%{transform:scale(1.3)}100%{transform:scale(1)}}',
  '@keyframes dsep-sparkle-burst{0%{opacity:0;transform:scale(.4)}45%{opacity:1;transform:scale(1.35)}100%{opacity:1;transform:scale(1)}}',

  /* ---------- motion preferences ---------- */
  '@media (prefers-reduced-motion: reduce){',
  '.dsep-icon,.dsep-slide,.dsep-slide-thumb,.dsep-slide-seg,.dsep-btn,.dsep-send,.dsep-revert,.dsep-retry,.dsep-iterate,.dsep-apply,.dsep-bar,.dsep-bar-retry,.dsep-candidate-answer,.dsep-ask-btn,.dsep-completion,.dsep-inspiration-more,.dsep-onboard,',
  '.dsep-root,.dsep-rays,.dsep-ray,.dsep-inspiration,.dsep-inspiration-item,.dsep-inspiration-item[data-loading="true"],',
  '.dsep-sidebar-sparkle,.dsep-sparkle-glyph,.dsep-sparkle-star,.dsep-sparkle-rays,.dsep-glyph-pen,.dsep-glyph-ink{animation:none!important;transition-duration:.01ms!important}',
  '}',
].join('\n')
