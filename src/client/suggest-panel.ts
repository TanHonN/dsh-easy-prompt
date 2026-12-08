/** Next-step suggestions in the conversation dock. */
import React from 'react'
import type { TFn } from './locales.js'
import { storeFor } from './store.js'
import { dismissSuggest, pickSuggestion, requestMoreSuggestions } from './suggest.js'
import { SUGGEST_COLUMNS } from './styles.js'
import { keepComposerFocus, keepInOverlay, StardeaGlyph, StrokeIcon } from './ui-controls.js'
import { useSessionState } from './use-session-state.js'

/**
 * The Stardea button at the foot of the suggestions panel: the only control that asks for more
 * (user decision). Its glyph pops on every click and turns while the new row is on its way.
 */
function MoreSuggestionsButton(props: { busy: boolean; t: TFn; onClick: () => void }): React.ReactElement {
  const { busy, t } = props
  const [pops, setPops] = React.useState(0)
  return React.createElement('button', {
    type: 'button',
    className: 'dsep-stardea dsep-suggest-more',
    'aria-label': t('suggestMoreTitle'),
    title: t('suggestMoreTitle'),
    'data-busy': busy ? 'true' : 'false',
    disabled: busy,
    onMouseDown: keepComposerFocus,
    onClick: () => { setPops((count: number) => count + 1); props.onClick() },
  },
  StardeaGlyph(pops),
  React.createElement('span', { className: 'dsep-stardea-label' }, t('suggestMore')),
  )
}

/**
 * The next-step suggestions panel, in the composer above its card (the dock slot), spanning its
 * width, so it pushes the transcript up rather than covering it. Suggestions are cards, two per
 * row; the Stardea button at its foot adds a row below. A card writes its sentence into the
 * composer and closes the panel. Closing keeps the suggestions.
 */
export function SuggestPopover(props: { sessionId?: string; t: TFn }): React.ReactElement | null {
  const { sessionId, t } = props
  useSessionState(sessionId)
  const titleId = React.useId()
  if (sessionId === undefined) return null
  const state = storeFor(sessionId)
  const suggest = state.suggest
  if (!suggest.open) return null
  const loading = suggest.generating
  const note = suggest.error !== null && !suggest.waitingForReply
    ? React.createElement('p', { className: 'dsep-suggest-note', 'data-kind': 'error', role: 'alert' }, suggest.error)
    : React.createElement('p', { className: 'dsep-suggest-note', role: 'status' }, t(
      suggest.waitingForReply ? 'suggestWaitTitle' : loading ? 'suggestLoading' : 'suggestMoreHint'))
  const footer = React.createElement('div', { className: 'dsep-suggest-foot' },
    note,
    suggest.waitingForReply ? null : React.createElement(MoreSuggestionsButton, {
      busy: suggest.controller !== null, t, onClick: () => { requestMoreSuggestions(sessionId, t) },
    }))
  return React.createElement('div', { className: 'dsep-suggest', role: 'dialog', 'aria-labelledby': titleId, 'aria-busy': loading, onClick: keepInOverlay },
    React.createElement('div', { className: 'dsep-suggest-head' },
      React.createElement('p', { id: titleId, className: 'dsep-suggest-title' }, t('suggestTitleHead')),
      React.createElement('button', {
        type: 'button', className: 'dsep-onboard-close', 'aria-label': t('suggestClose'), title: t('suggestClose'),
        onMouseDown: keepComposerFocus, onClick: () => { dismissSuggest(sessionId) },
      }, StrokeIcon('dsep-onboard-close-icon', 'close'))),
    React.createElement('ul', { className: 'dsep-suggest-list' },
      // Suggestions not yet confirmed for this point are from a past round: only placeholders show.
      ...(suggest.current && !suggest.waitingForReply ? suggest.suggestions : []).map((text) => React.createElement('li', { key: text },
        React.createElement('button', {
          type: 'button', className: 'dsep-suggest-item', onMouseDown: keepComposerFocus,
          onClick: () => { pickSuggestion(sessionId, text, state.actions) },
        }, text))),
      // The row on its way: placeholder cards where it will land.
      ...(loading ? Array.from({ length: SUGGEST_COLUMNS }, (_unused, index) => React.createElement('li', { key: 'loading-' + String(index), 'aria-hidden': 'true' },
        React.createElement('div', { className: 'dsep-suggest-item', 'data-loading': 'true' }))) : [])),
    footer,
  )
}
