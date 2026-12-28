/** Translate saved draft snapshots to and from the DSH-native editor. This module does not select drafts or submit messages. */
import { readDraftQuotes, type DraftQuote, type DraftReference, type DraftSnapshot } from './drafts.js'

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
  /** Present on shells that support passing a semantic document to setDraft. */
  readonly draftSnapshot?: unknown
  insertQuote?(text: string): boolean
  setDraft(text: string): void
  addAttachments(ids: readonly string[]): boolean
  removeAttachment(id: string): boolean
  beginCommand(claim: object, span: TokenSpan): boolean
  insertReference(reference: DraftReference, span: TokenSpan): boolean
  focus(): void
  notify(level: 'info' | 'error', text: string): void
}

interface SemanticDraftInput extends DraftSessionInput {
  setDraft(draft: string | DraftSnapshot): void
}

interface NativeDraftSnapshot { readonly text: string; readonly references: readonly unknown[]; readonly quotes?: unknown }

export function readNativeSnapshot(input: Pick<DraftSessionInput, 'draftSnapshot' | 'insertQuote'> | undefined): NativeDraftSnapshot | undefined {
  // Older shells can expose semantic @ references without supporting transcript quotes.
  if (typeof input?.insertQuote !== 'function') return undefined
  try {
    const snapshot = input.draftSnapshot as Partial<NativeDraftSnapshot> | null | undefined
    if (typeof snapshot?.text === 'string' && Array.isArray(snapshot.references)) return snapshot as NativeDraftSnapshot
  } catch { /* This shell does not expose a readable semantic document. */ }
  return undefined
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

/** A parked command can be temporarily literal while its catalog resolves, or after a failed lookup. */
const restoringCommands = new WeakMap<DraftSessionInput, {
  readonly revision: number
  readonly command: NonNullable<DraftSnapshot['command']>
}>()

export function readDraftCommand(claim: unknown, input: DraftSessionInput | undefined, revision: unknown): DraftSnapshot['command'] {
  const token = (claim as { token?: unknown } | null)?.token
  if (typeof token === 'string' && token !== '') return { token }
  const restoring = input === undefined ? undefined : restoringCommands.get(input)
  // Preserve only a restore this plugin initiated for this exact editor revision, not a text prefix.
  return restoring !== undefined && restoring.revision === revision ? restoring.command : undefined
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

/** Keep stored metadata when the editor cannot expose it for the same text. */
export function snapshotForSave(draft: string, occurrences: unknown, command: DraftSnapshot['command'], stored?: DraftSnapshot, native?: NativeDraftSnapshot): DraftSnapshot {
  const currentOccurrences = native?.text === draft ? native.references : occurrences
  const parsed = Array.isArray(currentOccurrences)
    ? currentOccurrences.map(readOccurrence).filter((reference): reference is DraftReference => reference !== undefined)
      .sort((a, b) => a.offset - b.offset)
    : undefined
  // An explicit empty list means the user removed the chips, even when their text is unchanged.
  const references = parsed !== undefined && planReferenceInsertion(draft, parsed) !== undefined
    ? parsed : draft === stored?.text ? stored.references : []
  const quoteData = native?.text === draft ? native.quotes : draft === stored?.text ? stored.quotes : undefined
  const quotes = readDraftQuotes(quoteData, draft, references, command?.token.trimEnd().length)
  return { text: draft, references, ...(command === undefined ? {} : { command }), ...(quotes === undefined ? {} : { quotes }) }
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

function loadPlan(snapshot: DraftSnapshot, editor: DraftEditor): ReferenceInsertionPlan | { native: SemanticDraftInput; quotes: readonly DraftQuote[] } | undefined {
  if (editor.input === undefined && (snapshot.references.length > 0 || typeof editor.actions?.setDraft !== 'function')) return undefined
  if (snapshot.command !== undefined && (editor.input === undefined || editor.triggers === undefined)) return undefined
  if (snapshot.quotes !== undefined && typeof editor.input?.setDraft === 'function' && readNativeSnapshot(editor.input) !== undefined) {
    return { native: editor.input as SemanticDraftInput, quotes: snapshot.quotes }
  }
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
  command: NonNullable<DraftSnapshot['command']>, input: DraftSessionInput, triggers: DraftInputTriggers,
  owner: ClaimRestore, notifyFailure: () => void,
): void {
  const token = command.token.trimEnd()
  const expectedRevision = input.state.getSnapshot().draftRev
  const restoring = { revision: expectedRevision, command }
  restoringCommands.set(input, restoring)
  const signal = owner.begin()
  void triggers.resolveClaim(token, signal).then((claim) => {
    if (signal.aborted || !owner.isCurrent() || restoringCommands.get(input) !== restoring) return
    const current = input.state.getSnapshot()
    if (claim === undefined || current.draftRev !== expectedRevision || current.phase !== 'plain'
      || !input.beginCommand(claim, { start: 0, end: token.length, draftRev: expectedRevision })) {
      notifyFailure()
    } else if (restoringCommands.get(input) === restoring) restoringCommands.delete(input)
  }).catch(() => { if (!signal.aborted) notifyFailure() })
}

/** Check both native node types before the caller commits the draft switch. */
function matchesRestoredDocument(restored: NativeDraftSnapshot | undefined, expected: DraftSnapshot, quotes: readonly DraftQuote[]): boolean {
  if (restored?.text !== expected.text || restored.references.length !== expected.references.length) return false
  const references = restored.references.map(readOccurrence)
    .filter((reference): reference is DraftReference => reference !== undefined).sort((a, b) => a.offset - b.offset)
  // The host may normalize presentation fields, but not the target or span of an @ reference.
  if (references.length !== expected.references.length || !references.every((reference, index) => {
    const target = expected.references[index]!
    return reference.source === target.source && reference.ref === target.ref && reference.offset === target.offset
      && reference.length === target.length && reference.clipboardText === target.clipboardText
  })) return false
  return JSON.stringify(readDraftQuotes(restored.quotes, restored.text, references)) === JSON.stringify(quotes)
}

/** Replace the editor contents; leave selection, focus, and rollback policy to the caller. */
export function loadDraftSnapshot(
  snapshot: DraftSnapshot, editor: DraftEditor, owner: ClaimRestore, reportReferenceFailure = true,
): boolean {
  const plan = loadPlan(snapshot, editor)
  if (plan === undefined) return false
  const { input, actions, triggers, notifyFailure } = editor
  // A different draft can have identical plain text and leave the native revision unchanged.
  if (input !== undefined) restoringCommands.delete(input)
  if ('native' in plan) {
    let restored: NativeDraftSnapshot | undefined
    try {
      // DSH restores quote and reference spans atomically. The existing claim owner still handles the slash chip.
      plan.native.setDraft({ text: snapshot.text, references: snapshot.references, quotes: plan.quotes })
      restored = readNativeSnapshot(plan.native)
    } catch { /* Roll back in the caller if the host rejected the structured document. */ }
    if (!matchesRestoredDocument(restored, snapshot, plan.quotes)) {
      if (reportReferenceFailure) notifyFailure()
      return false
    }
  } else {
    if (input === undefined) actions?.setDraft?.(plan.seedText)
    else input.setDraft(plan.seedText)
    if (!restoreReferences(plan, editor)) {
      input?.setDraft(snapshot.text)
      if (reportReferenceFailure) notifyFailure()
      return false
    }
    if (snapshot.quotes !== undefined && reportReferenceFailure) notifyFailure()
  }
  if (snapshot.command !== undefined && input !== undefined && triggers !== undefined) {
    restoreClaim(snapshot.command, input, triggers, owner, notifyFailure)
  }
  return true
}
