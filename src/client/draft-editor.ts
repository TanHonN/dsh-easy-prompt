/** Translate saved draft snapshots to and from the DSH-native editor. This module does not select drafts or submit messages. */
import type { DraftReference, DraftSnapshot } from './drafts.js'

interface TokenSpan { readonly start: number; readonly end: number; readonly draftRev: number }

export interface DraftInputActions {
  setDraft?(text: string): void
  insertText?(text: string, span: TokenSpan): boolean
}

interface ComposerState {
  readonly draft: string
  readonly phase: string
  readonly draftRev: number
  readonly attachmentIds: readonly string[]
  readonly occurrences: readonly DraftReference[]
  readonly claim?: { readonly token: string }
}

export interface DraftSessionInput {
  readonly state: { getSnapshot(): ComposerState }
  setDraft(text: string): void
  addAttachments(ids: readonly string[]): boolean
  removeAttachment(id: string): boolean
  beginCommand(claim: object, span: TokenSpan): boolean
  insertReference(reference: DraftReference, span: TokenSpan): boolean
  focus(): void
  notify(level: 'info' | 'error', text: string): void
}

export interface DraftInputTriggers {
  resolveClaim(token: string, signal: AbortSignal): Promise<object | undefined>
}

interface DraftEditor {
  readonly actions?: DraftInputActions
  readonly input?: DraftSessionInput
  readonly triggers?: DraftInputTriggers
  readonly notifyFailure: () => void
}

interface ClaimRestore {
  begin(): AbortSignal
  isCurrent(): boolean
}

export function isStableDraftPhase(phase: string | undefined): boolean {
  return phase === 'plain' || phase === 'claimed'
}

export function canSwitchDraftAttachments(
  input: DraftSessionInput | undefined, current: readonly string[], target: readonly string[],
): boolean {
  return attachmentSwitchIsEmpty(current, target) || supportsAttachmentMoves(input)
}

function attachmentSwitchIsEmpty(current: readonly string[], target: readonly string[]): boolean {
  return current.length === 0 && target.length === 0
}

function supportsAttachmentMoves(input: DraftSessionInput | undefined): input is DraftSessionInput {
  return typeof input?.removeAttachment === 'function' && typeof input.addAttachments === 'function'
}

/** Move handles in the native editor, without releasing the files parked on other drafts. */
export function switchDraftAttachments(
  input: DraftSessionInput | undefined, current: readonly string[], target: readonly string[],
): boolean {
  if (attachmentSwitchIsEmpty(current, target)) return true
  if (!supportsAttachmentMoves(input)) return false
  for (const id of current) if (!input.removeAttachment(id)) return false
  return target.length === 0 || input.addAttachments(target)
}

/** A native mutation may fail after changing some IDs; reconcile against the live editor. */
export function restoreDraftAttachments(
  input: DraftSessionInput | undefined, current: readonly string[], target: readonly string[],
): void {
  if (attachmentSwitchIsEmpty(current, target) || !supportsAttachmentMoves(input)) return
  try {
    const expected = new Set(current)
    for (const id of input.state.getSnapshot().attachmentIds) {
      if (!expected.has(id)) input.removeAttachment(id)
    }
    const present = new Set(input.state.getSnapshot().attachmentIds)
    const missing = current.filter((id) => !present.has(id))
    if (missing.length > 0) input.addAttachments(missing)
  } catch { /* Best effort; the caller reports the refused switch. */ }
}

function readOccurrence(value: unknown): DraftReference | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const item = value as Record<string, unknown>
  if (typeof item.source !== 'string' || typeof item.ref !== 'string' || typeof item.offset !== 'number'
    || typeof item.length !== 'number' || typeof item.label !== 'string' || typeof item.clipboardText !== 'string') return undefined
  const appearance = item.appearance
  if (appearance !== undefined && appearance !== 'session' && appearance !== 'file' && appearance !== 'folder') return undefined
  return {
    source: item.source, ref: item.ref, offset: item.offset, length: item.length,
    label: item.label, clipboardText: item.clipboardText,
    ...(appearance === undefined ? {} : { appearance }),
    ...(item.invalid === true ? { invalid: true } : {}),
  }
}

/** Keep stored metadata when the editor temporarily exposes the same draft as plain text. */
export function snapshotForSave(draft: string, occurrences: unknown, claim: unknown, stored?: DraftSnapshot): DraftSnapshot {
  const parsed = Array.isArray(occurrences)
    ? occurrences.map(readOccurrence).filter((reference): reference is DraftReference => reference !== undefined)
      .sort((a, b) => a.offset - b.offset)
    : []
  const liveReferences = planReferenceInsertion(draft, parsed) === undefined ? [] : parsed
  const references = liveReferences.length === 0 && draft === stored?.text ? stored.references : liveReferences
  const token = (claim as { token?: unknown } | null)?.token
  const command = typeof token === 'string' && token !== '' ? { token }
    : stored?.command !== undefined && draft.startsWith(stored.command.token) ? stored.command : undefined
  return { text: draft, references, ...(command === undefined ? {} : { command }) }
}

interface ReferenceInsertionPlan {
  readonly seedText: string
  readonly entries: readonly {
    readonly reference: DraftReference
    readonly seedOffset: number
    readonly removePadding: boolean
  }[]
}

/** Seed a separator only where the host would otherwise add one permanently (e.g. "@file,"). */
function planReferenceInsertion(text: string, source: readonly DraftReference[]): ReferenceInsertionPlan | undefined {
  const references = [...source].sort((a, b) => a.offset - b.offset)
  const entries: ReferenceInsertionPlan['entries'][number][] = []
  let previousEnd = 0
  let seedText = ''
  let padding = 0
  for (const reference of references) {
    const end = reference.offset + reference.length
    if (!Number.isInteger(reference.offset) || !Number.isInteger(reference.length)
      || reference.offset < previousEnd || reference.length <= 0 || end > text.length
      || reference.length !== reference.clipboardText.length
      || text.slice(reference.offset, end) !== reference.clipboardText) return undefined
    const removePadding = text.slice(end, end + 1) !== ' '
    entries.push({ reference, seedOffset: reference.offset + padding, removePadding })
    seedText += text.slice(previousEnd, end) + (removePadding ? ' ' : '')
    if (removePadding) padding += 1
    previousEnd = end
  }
  return { seedText: seedText + text.slice(previousEnd), entries }
}

function loadPlan(snapshot: DraftSnapshot, editor: DraftEditor): ReferenceInsertionPlan | undefined {
  if (editor.input === undefined && (snapshot.references.length > 0 || typeof editor.actions?.setDraft !== 'function')) return undefined
  if (snapshot.command !== undefined && (editor.input === undefined || editor.triggers === undefined)) return undefined
  const plan = planReferenceInsertion(snapshot.text, snapshot.references)
  if (plan?.entries.some((entry) => entry.removePadding) && typeof editor.actions?.insertText !== 'function') return undefined
  return plan
}

export function canLoadDraft(snapshot: DraftSnapshot, editor: DraftEditor): boolean {
  return loadPlan(snapshot, editor) !== undefined
}

/** Work right-to-left: each restored chip collapses to one editor position. */
function restoreReferences(plan: ReferenceInsertionPlan, editor: DraftEditor): boolean {
  const { input, actions } = editor
  if (input === undefined) return plan.entries.length === 0
  for (let i = plan.entries.length - 1; i >= 0; i--) {
    const { reference, seedOffset: start, removePadding } = plan.entries[i]!
    const { draftRev } = input.state.getSnapshot()
    if (!input.insertReference(reference, { start, end: start + reference.length, draftRev })) return false
    if (removePadding && actions?.insertText?.('', {
      start: start + 1, end: start + 2, draftRev: input.state.getSnapshot().draftRev,
    }) !== true) return false
  }
  return true
}

/** Keep resolving the slash command only while this draft and its written revision still own the editor. */
function restoreClaim(
  token: string, input: DraftSessionInput, triggers: DraftInputTriggers, owner: ClaimRestore, notifyFailure: () => void,
): void {
  const expectedRevision = input.state.getSnapshot().draftRev
  const signal = owner.begin()
  void triggers.resolveClaim(token, signal).then((claim) => {
    if (signal.aborted || !owner.isCurrent()) return
    const current = input.state.getSnapshot()
    if (claim === undefined || current.draftRev !== expectedRevision || current.phase !== 'plain'
      || !input.beginCommand(claim, { start: 0, end: token.length, draftRev: expectedRevision })) notifyFailure()
  }).catch(() => { if (!signal.aborted) notifyFailure() })
}

/** Replace the editor contents; leave selection, focus, and rollback policy to the caller. */
export function loadDraftSnapshot(
  snapshot: DraftSnapshot, editor: DraftEditor, owner: ClaimRestore, reportReferenceFailure = true,
): boolean {
  const plan = loadPlan(snapshot, editor)
  if (plan === undefined) return false
  const { input, actions, triggers, notifyFailure } = editor
  if (input === undefined) actions?.setDraft?.(plan.seedText)
  else input.setDraft(plan.seedText)
  if (!restoreReferences(plan, editor)) {
    input?.setDraft(snapshot.text)
    if (reportReferenceFailure) notifyFailure()
    return false
  }
  if (snapshot.command !== undefined && input !== undefined && triggers !== undefined) {
    restoreClaim(snapshot.command.token.trimEnd(), input, triggers, owner, notifyFailure)
  }
  return true
}
