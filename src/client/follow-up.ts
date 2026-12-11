/**
 * The follow-up panel: while a refine waits for answers it takes the composer seat (a
 * `conversation.composer` chain entry), shows the draft being refined, and lets the user
 * answer each question with Completion candidate answers, their own words, or both.
 *
 * Everything it shows lives in the session store (see `AskRun`); the panel only renders it
 * and forwards the user's actions to the refine flow.
 *
 * @module dsh-easy-prompt/client/follow-up
 */

import React from 'react'
import type { TFn } from './locales.js'
import { useModeState } from './mode.js'
import { SparkleGlyph, StrokeIcon } from './ui-controls.js'
import { useSessionState } from './use-session-state.js'
import { asFollowUp, cancelRefine, requestCandidateAnswers, setOwnWords, skipAsk, submitAsk, toggleCandidateAnswer } from './refine.js'
import { refineNavigationRevision, storeFor, type AskQuestion, type CandidateAnswer } from './store.js'

/** Locale key of each candidate answer source's tag; an answer from an unknown source shows no tag. */
const SOURCE_TAG_KEY: Readonly<Record<string, string>> = Object.freeze({
  web: 'sourceWeb',
  conversation: 'sourceConversation',
  proposal: 'sourceProposal',
})

/** The Completion button of one question; busy (and disabled) while its request runs. */
function CompletionButton(props: { busy: boolean; t: TFn; onClick: () => void }): React.ReactElement {
  const { busy, t } = props
  const [pops, setPops] = React.useState(0)
  const onClick = (): void => {
    setPops((count: number) => count + 1)
    props.onClick()
  }
  return React.createElement('button', {
    type: 'button',
    className: 'dsep-completion',
    'aria-label': t('completionAria'),
    title: t('completionAria'),
    'data-busy': busy ? 'true' : 'false',
    disabled: busy,
    onClick,
  },
  SparkleGlyph(pops),
  React.createElement('span', { className: 'dsep-sparkle-label' }, t('completion')),
  )
}

/** One candidate answer as a checkbox; ticking it adds its text to the question's answer. */
function CandidateAnswerOption(sessionId: string, question: AskQuestion, candidateAnswer: CandidateAnswer, t: TFn): React.ReactElement {
  const tagKey = Object.hasOwn(SOURCE_TAG_KEY, candidateAnswer.source) ? SOURCE_TAG_KEY[candidateAnswer.source] : undefined
  return React.createElement('label', { key: candidateAnswer.id, className: 'dsep-candidate-answer' },
    React.createElement('input', {
      type: 'checkbox',
      className: 'dsep-candidate-answer-check',
      checked: question.selected.has(candidateAnswer.id),
      onChange: () => { toggleCandidateAnswer(sessionId, question, candidateAnswer.id) },
    }),
    React.createElement('span', { className: 'dsep-candidate-answer-text' }, candidateAnswer.text),
    tagKey !== undefined ? React.createElement('span', { className: 'dsep-candidate-answer-source', 'data-source': candidateAnswer.source }, t(tagKey)) : null,
  )
}

/** One question: its text, Completion button, candidate answers, last Completion note, and own words. */
function QuestionBlock(props: { sessionId: string; question: AskQuestion; t: TFn }): React.ReactElement {
  const { sessionId, question, t } = props
  const textId = React.useId()
  const notice = question.notice
  return React.createElement('div', { className: 'dsep-ask-q', role: 'group', 'aria-labelledby': textId },
    React.createElement('div', { className: 'dsep-ask-q-head' },
      React.createElement('p', { className: 'dsep-ask-q-text', id: textId }, question.question),
      React.createElement(CompletionButton, { busy: question.pending, t, onClick: () => { void requestCandidateAnswers(sessionId, question, t) } }),
    ),
    question.candidateAnswers.length > 0
      ? React.createElement('div', { className: 'dsep-candidate-answers' }, question.candidateAnswers.map((candidateAnswer) => CandidateAnswerOption(sessionId, question, candidateAnswer, t)))
      : null,
    notice !== null
      ? React.createElement('p', { className: 'dsep-ask-error', 'data-kind': notice.kind, role: notice.kind === 'error' ? 'alert' : 'status' }, notice.text)
      : null,
    React.createElement('textarea', {
      className: 'dsep-ask-own',
      rows: 2,
      placeholder: t('askOwnWords'),
      'aria-label': t('askOwnWords'),
      'aria-describedby': textId,
      value: question.custom,
      onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => { setOwnWords(sessionId, question, event.target.value) },
    }),
  )
}

/**
 * The composer-chain entry. Renders only for this plugin's interaction and only while the
 * session's open run is the one the interaction names; anything else renders nothing.
 *
 * @param props - the chain's props: `matched` is the interaction the entry's selector returned.
 */
export function FollowUpPanel(props: { matched?: unknown; t: TFn }): React.ReactElement | null {
  const { t } = props
  const interaction = asFollowUp(props.matched)
  useSessionState(interaction?.sessionId)
  const { refineAndSend } = useModeState()
  const titleId = React.useId()
  const originalId = React.useId()
  const card = React.useRef<HTMLElement | null>(null)

  React.useEffect(() => {
    // The panel replaces the composer the user was typing in, which takes the focus with it.
    // Bring the focus here then, but never pull it away from anywhere still on screen.
    const node = card.current
    if (node === null || typeof document === 'undefined') return
    const active = document.activeElement
    if (active === null || active === document.body || active.getClientRects().length === 0) node.focus()
  }, [interaction?.key])

  if (interaction === null) return null
  const { sessionId } = interaction
  const state = storeFor(sessionId)
  const run = state.ask
  // The store is the authority: an interaction whose run already ended renders nothing.
  if (run === null || run.runId !== interaction.key) return null
  const sendIntent = state.sendIntent
  const willSend = refineAndSend && sendIntent?.eligible === true && sendIntent.navigationRevision === refineNavigationRevision(sessionId)

  return React.createElement('div', { className: 'dsep-ask' },
    React.createElement('section', { ref: card, className: 'dsep-ask-card', 'aria-labelledby': titleId, tabIndex: -1 },
      React.createElement('header', { className: 'dsep-ask-head' },
        React.createElement('h2', { className: 'dsep-ask-title', id: titleId }, t('askTitle')),
        React.createElement('button', {
          type: 'button',
          className: 'dsep-ask-close',
          'aria-label': t('askCancel'),
          title: t('askCancel'),
          onClick: () => { cancelRefine(sessionId, t) },
        }, StrokeIcon('dsep-ask-close-icon', 'close')),
      ),
      React.createElement('div', { className: 'dsep-ask-body' },
        willSend ? React.createElement('p', { className: 'dsep-ask-label' }, t('askSendHint')) : null,
        React.createElement('div', { className: 'dsep-ask-label', id: originalId }, t('askOriginal')),
        // `backup` is the draft the refine was started with: what the user typed.
        React.createElement('div', { className: 'dsep-ask-original', role: 'region', 'aria-labelledby': originalId, tabIndex: 0 }, state.backup),
        run.questions.map((question) => React.createElement(QuestionBlock, { key: question.id, sessionId, question, t })),
      ),
      React.createElement('footer', { className: 'dsep-ask-foot' },
        React.createElement('button', { type: 'button', className: 'dsep-ask-btn dsep-ask-skip', onClick: () => { skipAsk(sessionId, t) } }, t(willSend ? 'askSkipSend' : 'askSkip')),
        React.createElement('button', { type: 'button', className: 'dsep-ask-btn dsep-ask-submit', onClick: () => { submitAsk(sessionId, t) } }, t(willSend ? 'askSubmitSend' : 'askSubmit')),
      ),
    ),
  )
}
