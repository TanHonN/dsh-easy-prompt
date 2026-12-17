/** Apply pending results only through the mounted composer that produced their baseline. */
import React from 'react'
import { applyRefine, draftBaseline, draftMatches, isPlainMessage } from './refine.js'
import {
  hasNativeQuestion, refineNavigationRevision, shouldRevokeSendIntentOnUnmount,
  type AttachmentSerializer, type DraftBaseline, type InputActionsFace, type SessionState,
} from './store.js'

const NO_ATTACHMENTS: readonly string[] = Object.freeze([])

/** A result that was written and still needs confirmation from the mounted input snapshot. */
interface WrittenResult {
  draft: DraftBaseline
  navigationRevision: number
}

/** Bridge the mounted composer to sibling slots and apply pending refinements in it. */
export function useMountedRefineResult({
  state, sessionId, actions, serializeAttachments, draft, revision, attachmentIds, frozen, canSend,
}: {
  state: SessionState | null
  sessionId: string | undefined
  actions: InputActionsFace | null
  serializeAttachments: AttachmentSerializer | undefined
  draft: string
  revision: number | undefined
  attachmentIds: readonly string[]
  frozen: boolean
  canSend: boolean
}): { pending: boolean; conflict: boolean } {
  const pending = state?.phase === 'pending'
  const conflict = pending && !draftMatches(state.baseline, draft, revision, attachmentIds, actions)

  // Sibling slots can use the mounted composer for prompts and failure Retry. A
  // request that outlives this slot keeps its baseline, never these mutable input actions.
  React.useLayoutEffect(() => {
    if (state === null) return undefined
    state.actions = actions
    state.attachmentIds = attachmentIds
    state.serialize = serializeAttachments ?? null
    return () => {
      if (state.actions !== actions) return
      state.actions = null
      state.attachmentIds = NO_ATTACHMENTS
      state.serialize = null
    }
  }, [state, actions, attachmentIds, serializeAttachments])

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
      && draftMatches(written.draft, draft, revision, attachmentIds, actions)
      && actions.captureInsertion?.().draftRev === revision) {
      // DSH owns admission, queueing and failure UI.
      actions.submit?.()
    }

    const intent = state.sendIntent
    if (intent !== null && (!canSend
      || state.baseline?.owner?.deref() !== actions || !draftMatches(state.baseline, draft, revision, attachmentIds, actions))) {
      intent.eligible = false
    }
    if (!pending || conflict || frozen) return

    // Write the pending result now; only a subsequent host snapshot can confirm it for submission.
    const enhanced = state.enhanced
    const sendAfterWrite = intent?.eligible === true && isPlainMessage(enhanced)
    if (!applyRefine(sessionId, draft, revision, actions)) return
    if (!sendAfterWrite || navigationRevision === undefined) return
    const writtenRevision = actions.captureInsertion?.().draftRev
    if (writtenRevision !== undefined) {
      writtenResult.current = { draft: draftBaseline(enhanced, writtenRevision, attachmentIds, actions), navigationRevision }
    }
  }, [state, sessionId, actions, pending, conflict, frozen, draft, revision, attachmentIds, canSend])

  return { pending, conflict }
}
