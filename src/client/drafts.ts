/** Session-scoped unsent prompts managed beside the one native DSH composer. */

export interface DraftReference {
  readonly source: string
  readonly ref: string
  readonly offset: number
  readonly length: number
  readonly label: string
  readonly appearance?: 'session' | 'file' | 'folder'
  readonly clipboardText: string
  readonly invalid?: boolean
}

interface DraftQuoteSummary {
  readonly label: string
  readonly title: string
  readonly detail?: string
  readonly body: string
}

/** Native transcript quote coordinates are in the draft's Markdown text, not its editor nodes. */
export interface DraftQuote {
  readonly offset: number
  readonly length: number
  readonly text: string
  readonly summary?: DraftQuoteSummary
}

export interface DraftSnapshot {
  readonly text: string
  readonly references: readonly DraftReference[]
  readonly command?: { readonly token: string }
  readonly quotes?: readonly DraftQuote[]
}

export interface DraftItem {
  readonly id: string
  readonly snapshot: DraftSnapshot
  /** Runtime-only DSH attachment handles; never serialized to browser storage. */
  readonly attachmentIds: readonly string[]
}

export interface DraftListState {
  readonly items: readonly DraftItem[]
  readonly activeId: string
  /** Native text revisions need not change when switching between identical drafts. */
  readonly selectionVersion: number
}

const STORAGE_PREFIX = 'dsh-easy-prompt.drafts.v1:'
const states = new Map<string, DraftListState>()
const listeners = new Map<string, Set<() => void>>()
let nextId = 0

function newId(): string {
  nextId += 1
  return Date.now().toString(36) + '-' + nextId.toString(36)
}

function blankItem(): DraftItem {
  return { id: newId(), snapshot: { text: '', references: [] }, attachmentIds: [] }
}

function copySnapshot(snapshot: DraftSnapshot): DraftSnapshot {
  return {
    text: snapshot.text,
    references: snapshot.references.map((reference) => ({ ...reference })),
    ...(snapshot.command === undefined ? {} : { command: { token: snapshot.command.token } }),
    ...(snapshot.quotes === undefined ? {} : { quotes: snapshot.quotes.map(({ summary, ...quote }) => ({
      ...quote, ...(summary === undefined ? {} : { summary: { ...summary } }),
    })) }),
  }
}

function readQuoteSummary(value: unknown): DraftQuoteSummary | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const { label, title, detail, body } = value as Record<string, unknown>
  if (typeof label !== 'string' || typeof title !== 'string' || typeof body !== 'string'
    || (detail !== undefined && typeof detail !== 'string')) return undefined
  return { label, title, ...(detail === undefined ? {} : { detail }), body }
}

/** Malformed quote metadata must not alter the text or overlap another native node on restore. */
export function readDraftQuotes(value: unknown, text: string, references: readonly DraftReference[], commandLength = 0): readonly DraftQuote[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined
  const quotes: DraftQuote[] = []
  for (const candidate of value) {
    if (candidate === null || typeof candidate !== 'object') return undefined
    const { offset, length, text: rawText, summary } = candidate as Record<string, unknown>
    if (typeof offset !== 'number' || !Number.isInteger(offset) || offset < commandLength
      || typeof length !== 'number' || !Number.isInteger(length) || length <= 0
      || typeof rawText !== 'string' || rawText.trim() === '') return undefined
    // Match DSH's formatQuoteText: normalize line endings and prefix each line with '> '.
    const markdown = rawText.replace(/\r\n?/gu, '\n').split('\n').map((line) => '> ' + line).join('\n')
    if (length !== markdown.length || offset + length > text.length || text.slice(offset, offset + length) !== markdown) return undefined
    const preview = readQuoteSummary(summary)
    quotes.push({ offset, length, text: rawText, ...(preview === undefined ? {} : { summary: preview }) })
  }
  const ordered = quotes.sort((a, b) => a.offset - b.offset)
  let previousEnd = commandLength
  for (const span of [...references, ...ordered].sort((a, b) => a.offset - b.offset)) {
    if (span.offset < previousEnd) return undefined
    previousEnd = span.offset + span.length
  }
  return ordered
}

function validSnapshot(value: unknown): DraftSnapshot | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const record = value as Record<string, unknown>
  if (typeof record.text !== 'string' || !Array.isArray(record.references)) return undefined
  const references: DraftReference[] = []
  for (const item of record.references) {
    if (item === null || typeof item !== 'object') return undefined
    const reference = item as Record<string, unknown>
    if (typeof reference.source !== 'string' || typeof reference.ref !== 'string'
      || typeof reference.offset !== 'number' || !Number.isInteger(reference.offset) || reference.offset < 0
      || typeof reference.length !== 'number' || !Number.isInteger(reference.length) || reference.length <= 0
      || typeof reference.label !== 'string' || typeof reference.clipboardText !== 'string'
      || reference.length !== reference.clipboardText.length
      || record.text.slice(reference.offset, reference.offset + reference.length) !== reference.clipboardText) return undefined
    if (reference.appearance !== undefined && reference.appearance !== 'session'
      && reference.appearance !== 'file' && reference.appearance !== 'folder') return undefined
    if (reference.invalid !== undefined && typeof reference.invalid !== 'boolean') return undefined
    references.push({
      source: reference.source,
      ref: reference.ref,
      offset: reference.offset,
      length: reference.length,
      label: reference.label,
      clipboardText: reference.clipboardText,
      ...(reference.appearance === undefined ? {} : { appearance: reference.appearance }),
      ...(reference.invalid === undefined ? {} : { invalid: reference.invalid }),
    })
  }
  references.sort((a, b) => a.offset - b.offset)
  let previousEnd = 0
  for (const reference of references) {
    if (reference.offset < previousEnd) return undefined
    previousEnd = reference.offset + reference.length
  }
  let command: DraftSnapshot['command']
  if (record.command !== undefined) {
    if (record.command === null || typeof record.command !== 'object') return undefined
    const token = (record.command as Record<string, unknown>).token
    if (typeof token !== 'string') return undefined
    const spelling = token.trimEnd()
    if (!/^\/\S/u.test(spelling) || !record.text.startsWith(spelling)
      || references.some((reference) => reference.offset < spelling.length)) return undefined
    command = { token }
  }
  const quotes = readDraftQuotes(record.quotes, record.text, references, command?.token.trimEnd().length)
  return { text: record.text, references, ...(command === undefined ? {} : { command }), ...(quotes === undefined ? {} : { quotes }) }
}

export function isBlankDraft(snapshot: DraftSnapshot, attachmentIds: readonly string[] = []): boolean {
  return snapshot.text === '' && snapshot.references.length === 0 && snapshot.command === undefined
    && attachmentIds.length === 0
}

/** Retain one blank slot, preferring the active one. */
function normalize(state: DraftListState): DraftListState {
  const blank = (item: DraftItem): boolean => isBlankDraft(item.snapshot, item.attachmentIds)
  const spare = state.items.find((item) => item.id === state.activeId && blank(item))
    ?? state.items.find(blank) ?? blankItem()
  const items = state.items.filter((item) => !blank(item) || item.id === spare.id)
  if (!items.includes(spare)) items.push(spare)
  const activeId = items.some((item) => item.id === state.activeId) ? state.activeId : items[0]!.id
  return { ...state, items, activeId }
}

function parseState(value: unknown): DraftListState | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const record = value as Record<string, unknown>
  if (!Array.isArray(record.items) || typeof record.activeId !== 'string') return undefined
  const ids = new Set<string>()
  const items: DraftItem[] = []
  for (const candidate of record.items) {
    if (candidate === null || typeof candidate !== 'object') return undefined
    const item = candidate as Record<string, unknown>
    if (typeof item.id !== 'string' || item.id === '' || ids.has(item.id)) return undefined
    const snapshot = validSnapshot(item.snapshot)
    if (snapshot === undefined) return undefined
    ids.add(item.id)
    // Attachment IDs are owned by the live DSH ConversationController. Ignore any
    // IDs in old or hand-edited storage records rather than restoring stale handles.
    items.push({ id: item.id, snapshot, attachmentIds: [] })
  }
  if (!ids.has(record.activeId)) return undefined
  return normalize({ items, activeId: record.activeId, selectionVersion: 0 })
}

function readStored(sessionId: string): DraftListState | undefined {
  try {
    if (typeof window === 'undefined') return undefined
    const value = window.localStorage.getItem(STORAGE_PREFIX + encodeURIComponent(sessionId))
    return value === null ? undefined : parseState(JSON.parse(value) as unknown)
  } catch { return undefined }
}

function persist(sessionId: string, state: DraftListState): void {
  try {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(STORAGE_PREFIX + encodeURIComponent(sessionId), JSON.stringify({
      items: state.items.map(({ id, snapshot }) => ({ id, snapshot })),
      activeId: state.activeId,
    }))
  } catch { /* Keep the active session usable when browser storage is unavailable. */ }
}

function publish(sessionId: string, state: DraftListState): void {
  const normalized = normalize(state)
  states.set(sessionId, normalized)
  persist(sessionId, normalized)
  for (const listener of listeners.get(sessionId) ?? []) {
    try { listener() } catch { /* A subscriber cannot block other draft rows. */ }
  }
}

export function draftListFor(sessionId: string): DraftListState {
  let state = states.get(sessionId)
  if (state === undefined) {
    state = readStored(sessionId) ?? normalize({ items: [], activeId: '', selectionVersion: 0 })
    states.set(sessionId, state)
  }
  return state
}

export function subscribeDraftList(sessionId: string, listener: () => void): () => void {
  let set = listeners.get(sessionId)
  if (set === undefined) { set = new Set(); listeners.set(sessionId, set) }
  set.add(listener)
  return () => {
    if (set!.delete(listener) && set!.size === 0) listeners.delete(sessionId)
  }
}

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index])
}

function copyIds(ids: readonly string[]): readonly string[] {
  return [...new Set(ids.filter((id) => typeof id === 'string' && id !== ''))]
}

export function saveActiveDraft(sessionId: string, snapshot: DraftSnapshot, attachmentIds: readonly string[]): void {
  const state = draftListFor(sessionId)
  const active = state.items.find((item) => item.id === state.activeId)
  const ids = copyIds(attachmentIds)
  if (active !== undefined && JSON.stringify(active.snapshot) === JSON.stringify(snapshot)
    && sameIds(active.attachmentIds, ids)) return
  const items = state.items.map((item) => item.id === state.activeId
    ? { ...item, snapshot: copySnapshot(snapshot), attachmentIds: ids } : item)
  publish(sessionId, { ...state, items })
}

export interface DraftSelection {
  readonly snapshot: DraftSnapshot
  readonly attachmentIds: readonly string[]
}

export function prepareDraftSelection(
  sessionId: string, id: string, current: DraftSnapshot, currentAttachmentIds: readonly string[],
): DraftSelection | undefined {
  saveActiveDraft(sessionId, current, currentAttachmentIds)
  const state = draftListFor(sessionId)
  const selected = state.items.find((item) => item.id === id)
  if (selected === undefined || id === state.activeId) return undefined
  return { snapshot: copySnapshot(selected.snapshot), attachmentIds: copyIds(selected.attachmentIds) }
}

export function activateDraft(sessionId: string, id: string): boolean {
  const state = draftListFor(sessionId)
  if (!state.items.some((item) => item.id === id)) return false
  if (state.activeId !== id) publish(sessionId, { ...state, activeId: id, selectionVersion: state.selectionVersion + 1 })
  return true
}

/** Read without initializing the draft list on clients that do not use it. */
export function draftSelectionVersion(sessionId: string): number {
  return states.get(sessionId)?.selectionVersion ?? 0
}

/** Release attachments parked on inactive drafts when this client plugin is unloaded. */
export function releaseParkedDraftAttachments(release: (id: string) => void): void {
  for (const [sessionId, state] of states) {
    const activeIds = new Set(state.items.find((item) => item.id === state.activeId)?.attachmentIds ?? [])
    const parkedIds = new Set(state.items.filter((item) => item.id !== state.activeId).flatMap((item) => item.attachmentIds))
    for (const id of parkedIds) if (!activeIds.has(id)) release(id)
    const items = state.items.map((item) => item.id === state.activeId || item.attachmentIds.length === 0
      ? item : { ...item, attachmentIds: [] })
    if (items.some((item, index) => item !== state.items[index])) states.set(sessionId, { ...state, items })
  }
}
