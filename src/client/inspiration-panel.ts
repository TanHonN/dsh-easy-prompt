/** Inspiration prompts in the conversation dock. */
import React from 'react'
import type { TFn } from './locales.js'
import { storeFor } from './store.js'
import { dismissInspiration, pickInspiration, requestMoreInspiration } from './inspiration.js'
import { INSPIRATION_COLUMNS } from './styles.js'
import { keepComposerFocus, keepInOverlay, SparkleGlyph, StrokeIcon } from './ui-controls.js'
import { useSessionState } from './use-session-state.js'

/**
 * The More inspiration button at the foot of the prompts panel: the only control that asks for more
 * (user decision). Its glyph pops on every click and turns while the new row is on its way.
 */
function MoreInspirationButton(props: { busy: boolean; t: TFn; onClick: () => void }): React.ReactElement {
  const { busy, t } = props
  const [pops, setPops] = React.useState(0)
  return React.createElement('button', {
    type: 'button',
    className: 'dsep-inspiration-more',
    'aria-label': t('inspirationMoreTitle'),
    title: t('inspirationMoreTitle'),
    'data-busy': busy ? 'true' : 'false',
    disabled: busy,
    onMouseDown: keepComposerFocus,
    onClick: () => { setPops((count: number) => count + 1); props.onClick() },
  },
  SparkleGlyph(pops),
  React.createElement('span', { className: 'dsep-sparkle-label' }, t('inspirationMore')),
  )
}

/**
 * The inspiration prompts panel, in the composer above its card (the dock slot), spanning its
 * width, so it pushes the transcript up rather than covering it. Prompts appear as cards, two per
 * row; the More inspiration button at its foot adds another row below. A card writes its sentence into the
 * composer and closes the panel. Closing keeps the prompts.
 */
export function InspirationPopover(props: { sessionId?: string; t: TFn }): React.ReactElement | null {
  const { sessionId, t } = props
  useSessionState(sessionId)
  const titleId = React.useId()
  if (sessionId === undefined) return null
  const state = storeFor(sessionId)
  const inspiration = state.inspiration
  if (!inspiration.open) return null
  const loading = inspiration.generating
  const note = inspiration.error !== null && !inspiration.waitingForReply
    ? React.createElement('p', { className: 'dsep-inspiration-note', 'data-kind': 'error', role: 'alert' }, inspiration.error)
    : React.createElement('p', { className: 'dsep-inspiration-note', role: 'status' }, t(
      inspiration.waitingForReply ? 'inspirationWaitTitle' : loading ? 'inspirationLoading' : 'inspirationMoreHint'))
  const footer = React.createElement('div', { className: 'dsep-inspiration-foot' },
    note,
    inspiration.waitingForReply ? null : React.createElement(MoreInspirationButton, {
      busy: inspiration.controller !== null, t, onClick: () => { requestMoreInspiration(sessionId, t) },
    }))
  return React.createElement('div', { className: 'dsep-inspiration', role: 'dialog', 'aria-labelledby': titleId, 'aria-busy': loading, onClick: keepInOverlay },
    React.createElement('div', { className: 'dsep-inspiration-head' },
      React.createElement('p', { id: titleId, className: 'dsep-inspiration-title' }, t('inspirationTitleHead')),
      React.createElement('button', {
        type: 'button', className: 'dsep-onboard-close', 'aria-label': t('inspirationClose'), title: t('inspirationClose'),
        onMouseDown: keepComposerFocus, onClick: () => { dismissInspiration(sessionId) },
      }, StrokeIcon('dsep-onboard-close-icon', 'close'))),
    React.createElement('ul', { className: 'dsep-inspiration-list' },
      // Inspiration not yet confirmed for this point are from a past round: only placeholders show.
      ...(inspiration.current && !inspiration.waitingForReply ? inspiration.prompts : []).map((text) => React.createElement('li', { key: text },
        React.createElement('button', {
          type: 'button', className: 'dsep-inspiration-item', onMouseDown: keepComposerFocus,
          onClick: () => { pickInspiration(sessionId, text, state.actions) },
        }, text))),
      // The row on its way: placeholder cards where it will land.
      ...(loading ? Array.from({ length: INSPIRATION_COLUMNS }, (_unused, index) => React.createElement('li', { key: 'loading-' + String(index), 'aria-hidden': 'true' },
        React.createElement('div', { className: 'dsep-inspiration-item', 'data-loading': 'true' }))) : [])),
    footer,
  )
}
