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

export interface DraftSnapshot {
  readonly text: string
  readonly references: readonly DraftReference[]
  readonly command?: { readonly token: string }
}

export interface DraftItem {
  readonly id: string
  readonly snapshot: DraftSnapshot
}

export interface DraftListState {
  readonly items: readonly DraftItem[]
  readonly activeId: string
  /** Uploads belong to DSH's active composer and are never stored in a draft snapshot. */
  readonly activeHasAttachments: boolean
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
  return { id: newId(), snapshot: { text: '', references: [] } }
}

function copySnapshot(snapshot: DraftSnapshot): DraftSnapshot {
  return {
    text: snapshot.text,
    references: snapshot.references.map((reference) => ({ ...reference })),
    ...(snapshot.command === undefined ? {} : { command: { token: snapshot.command.token } }),
  }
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
  const rawCommand = record.command
  if (rawCommand === undefined) return { text: record.text, references }
  if (rawCommand === null || typeof rawCommand !== 'object') return undefined
  const token = (rawCommand as Record<string, unknown>).token
  const spelling = typeof token === 'string' ? token.trimEnd() : ''
  if (!/^\/\S/u.test(spelling) || !record.text.startsWith(spelling)
    || references.some((reference) => reference.offset < spelling.length)) return undefined
  return { text: record.text, references, command: { token: token as string } }
}

export function isBlankDraft(snapshot: DraftSnapshot): boolean {
  return snapshot.text === '' && snapshot.references.length === 0 && snapshot.command === undefined
}

/** Retain one blank slot, preferring the active one unless the native editor owns uploads. */
function normalize(state: DraftListState): DraftListState {
  const blank = (item: DraftItem): boolean => isBlankDraft(item.snapshot)
    && !(item.id === state.activeId && state.activeHasAttachments)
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
    items.push({ id: item.id, snapshot })
  }
  if (!ids.has(record.activeId)) return undefined
  return normalize({ items, activeId: record.activeId, activeHasAttachments: false })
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
      items: state.items,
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
    state = readStored(sessionId) ?? normalize({ items: [], activeId: '', activeHasAttachments: false })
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

export function saveActiveDraft(sessionId: string, snapshot: DraftSnapshot, activeHasAttachments: boolean): void {
  const state = draftListFor(sessionId)
  const active = state.items.find((item) => item.id === state.activeId)
  if (active !== undefined && JSON.stringify(active.snapshot) === JSON.stringify(snapshot)
    && state.activeHasAttachments === activeHasAttachments) return
  const items = state.items.map((item) => item.id === state.activeId ? { ...item, snapshot: copySnapshot(snapshot) } : item)
  publish(sessionId, { ...state, items, activeHasAttachments })
}

export function prepareDraftSelection(sessionId: string, id: string, current: DraftSnapshot): DraftSnapshot | undefined {
  saveActiveDraft(sessionId, current, false)
  const state = draftListFor(sessionId)
  const selected = state.items.find((item) => item.id === id)
  if (selected === undefined || id === state.activeId) return undefined
  return copySnapshot(selected.snapshot)
}

export function activateDraft(sessionId: string, id: string): boolean {
  const state = draftListFor(sessionId)
  if (!state.items.some((item) => item.id === id)) return false
  if (state.activeId !== id) publish(sessionId, { ...state, activeId: id })
  return true
}
