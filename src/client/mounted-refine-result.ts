/** Apply pending results only through the mounted composer that produced their baseline. */
import React from 'react'
import { applyRefine, draftMatches, isPlainMessage, matchesLiveSendDraft } from './refine.js'
import {
  hasNativeQuestion, refineNavigationRevision, refineSendAuthorizationRevision, shouldRevokeSendIntentOnUnmount,
  type AttachmentSerializer, type DraftBaseline, type InputActionsFace, type RefineInputSource, type SessionState,
} from './store.js'

/** A result that was written and still needs confirmation from the mounted input snapshot. */
interface WrittenResult {
  draft: DraftBaseline
  navigationRevision: number
  authorization: number
}

/** Bridge the mounted composer to sibling slots and apply pending refinements in it. */
export function useMountedRefineResult({
  state, sessionId, actions, inputSource, serializeAttachments, draft, revision, attachmentIds, frozen, canSend,
}: {
  state: SessionState | null
  sessionId: string | undefined
  actions: InputActionsFace | null
  inputSource: RefineInputSource | undefined
  serializeAttachments: AttachmentSerializer | undefined
  draft: string
  revision: number | undefined
  attachmentIds: readonly string[]
  frozen: boolean
  canSend: boolean
}): { pending: boolean; conflict: boolean } {
  const pending = state?.phase === 'pending'
  const conflict = pending && sessionId !== undefined && !draftMatches(sessionId, state.baseline, draft, revision, attachmentIds, actions)

  // Sibling slots can use the mounted composer for prompts and failure Retry. A
  // request that outlives this slot keeps its baseline, never these mutable input actions.
  React.useLayoutEffect(() => {
    if (state === null) return undefined
    state.actions = actions
    state.inputSource = inputSource
    state.mountedDraft = { text: draft, revision, attachmentIds, frozen }
    state.serialize = serializeAttachments ?? null
    return () => {
      if (state.actions !== actions) return
      state.actions = null
      state.inputSource = undefined
      state.mountedDraft = null
      state.serialize = null
    }
  }, [state, actions, inputSource, draft, revision, attachmentIds, frozen, serializeAttachments])

  const writtenResult = React.useRef<WrittenResult | null>(null)
  React.useLayoutEffect(() => () => {
    writtenResult.current = null
    // Navigating to another session preserves this one-shot send; leaving the session surface revokes it.
    if (state?.sendIntent != null && state.baseline?.owner?.deref() === actions
      && !hasNativeQuestion(sessionId) && shouldRevokeSendIntentOnUnmount(sessionId)) {
      state.sendIntent.eligible = false
    }
  }, [state, actions, sessionId])

  React.useLayoutEffect(() => {
    if (state === null || sessionId === undefined || actions === null) return
    const navigationRevision = refineNavigationRevision(sessionId)

    // This layout pass consumes the previous write record, even when the host snapshot does not match.
    const written = writtenResult.current
    writtenResult.current = null
    if (written !== null && written.navigationRevision === navigationRevision && canSend
      && state.phase === 'done' && state.actions === actions && written.draft.owner?.deref() === actions
      && draftMatches(sessionId, written.draft, draft, revision, attachmentIds, actions)
      && actions.captureInsertion?.().draftRev === revision
      && (inputSource === undefined || matchesLiveSendDraft(sessionId, written.draft, inputSource, actions))
      && written.authorization === refineSendAuthorizationRevision()) {
      // DSH owns admission, queueing and failure UI.
      actions.submit?.()
    }

    const intent = state.sendIntent
    const baseline = state.baseline
    if (intent !== null && (!canSend
      || baseline?.owner?.deref() !== actions || !draftMatches(sessionId, baseline, draft, revision, attachmentIds, actions)
      || (inputSource !== undefined && !matchesLiveSendDraft(sessionId, baseline, inputSource, actions)))) {
      intent.eligible = false
    }
    if (!pending || conflict || frozen) return

    // Write the pending result now; only a subsequent host snapshot can confirm it for submission.
    const enhanced = state.enhanced
    const sendAfterWrite = intent?.eligible === true && isPlainMessage(enhanced)
    const authorization = refineSendAuthorizationRevision()
    if (!applyRefine(sessionId, draft, revision, actions)) return
    if (!sendAfterWrite || navigationRevision === undefined || baseline === null) return
    const writtenRevision = actions.captureInsertion?.().draftRev
    if (writtenRevision !== undefined) {
      writtenResult.current = { draft: { ...baseline, text: enhanced, revision: writtenRevision }, navigationRevision, authorization }
    }
  }, [state, sessionId, actions, inputSource, pending, conflict, frozen, draft, revision, attachmentIds, canSend])

  return { pending, conflict }
}
