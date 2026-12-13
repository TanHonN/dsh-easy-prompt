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

export interface PendingDraftSend {
  readonly draftId: string
  readonly sawBusy: boolean
}

export interface DraftListState {
  readonly items: readonly DraftItem[]
  readonly activeId: string
  readonly pendingSend: PendingDraftSend | null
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

function isBlank(item: DraftItem): boolean {
  return item.snapshot.text === '' && item.snapshot.references.length === 0 && item.snapshot.command === undefined
}

function normalize(state: DraftListState): DraftListState {
  const items = [...state.items]
  while (items.length < 2) items.push(blankItem())
  if (!isBlank(items[items.length - 1]!)) items.push(blankItem())
  const activeId = items.some((item) => item.id === state.activeId) ? state.activeId : items[0]!.id
  return { items, activeId, pendingSend: state.pendingSend }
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
  return normalize({ items, activeId: record.activeId, pendingSend: null })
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
    state = readStored(sessionId) ?? normalize({ items: [blankItem(), blankItem()], activeId: '', pendingSend: null })
    state = { ...state, activeId: state.items.some((item) => item.id === state!.activeId) ? state.activeId : state.items[0]!.id }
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

export function saveActiveDraft(sessionId: string, snapshot: DraftSnapshot): void {
  const state = draftListFor(sessionId)
  const active = state.items.find((item) => item.id === state.activeId)
  if (active !== undefined && JSON.stringify(active.snapshot) === JSON.stringify(snapshot)) return
  const items = state.items.map((item) => item.id === state.activeId ? { ...item, snapshot: copySnapshot(snapshot) } : item)
  publish(sessionId, { ...state, items })
}

export function prepareDraftSelection(sessionId: string, id: string, current: DraftSnapshot): DraftSnapshot | undefined {
  saveActiveDraft(sessionId, current)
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

export function insertDraftSnapshot(sessionId: string, id: string): DraftSnapshot | undefined {
  const item = draftListFor(sessionId).items.find((candidate) => candidate.id === id)
  if (item === undefined || item.snapshot.text === '') return undefined
  return copySnapshot(item.snapshot)
}

export interface DraftRemovalPlan {
  readonly source: DraftListState
  readonly next: DraftListState
  readonly nextSnapshot?: DraftSnapshot
}

export function prepareDraftRemoval(sessionId: string, id: string): DraftRemovalPlan | undefined {
  const state = draftListFor(sessionId)
  if (state.pendingSend?.draftId === id) return undefined
  const index = state.items.findIndex((item) => item.id === id)
  if (index < 0) return undefined
  const removedActive = state.activeId === id
  let items = state.items.filter((item) => item.id !== id)
  if (items.length < 2) items = [...items, blankItem()]
  if (!items.some(isBlank)) items.push(blankItem())
  const activeId = removedActive ? (items[Math.min(index, items.length - 1)]?.id ?? items[0]!.id) : state.activeId
  const next = items.find((item) => item.id === activeId)
  return {
    source: state,
    next: { ...state, items, activeId, pendingSend: null },
    ...(removedActive ? { nextSnapshot: copySnapshot(next!.snapshot) } : {}),
  }
}

export function commitDraftRemoval(sessionId: string, plan: DraftRemovalPlan): boolean {
  if (draftListFor(sessionId) !== plan.source) return false
  publish(sessionId, plan.next)
  return true
}

export function prepareDraftSend(sessionId: string, id: string, current: DraftSnapshot): DraftSnapshot | undefined {
  const state = draftListFor(sessionId)
  if (state.pendingSend !== null) return undefined
  saveActiveDraft(sessionId, current)
  const latest = draftListFor(sessionId)
  const item = latest.items.find((candidate) => candidate.id === id)
  if (item === undefined || item.snapshot.text.trim() === '') return undefined
  return copySnapshot(item.snapshot)
}

export function beginDraftSend(sessionId: string, id: string, expected: DraftSnapshot): boolean {
  const state = draftListFor(sessionId)
  if (state.pendingSend !== null) return false
  const item = state.items.find((candidate) => candidate.id === id)
  if (item === undefined || item.snapshot.text.trim() === ''
    || JSON.stringify(item.snapshot) !== JSON.stringify(expected)) return false
  publish(sessionId, {
    ...state,
    activeId: id,
    pendingSend: { draftId: id, sawBusy: false },
  })
  return true
}

export interface SendSettlement {
  readonly accepted: boolean
  readonly nextSnapshot?: DraftSnapshot
}

export function cancelDraftSend(sessionId: string, id: string): void {
  const state = draftListFor(sessionId)
  if (state.pendingSend?.draftId === id) publish(sessionId, { ...state, pendingSend: null })
}

export function markDraftSendBusy(sessionId: string, id: string): void {
  const state = draftListFor(sessionId)
  const pending = state.pendingSend
  if (pending?.draftId === id && !pending.sawBusy) {
    publish(sessionId, { ...state, pendingSend: { ...pending, sawBusy: true } })
  }
}

export function observeDraftSend(sessionId: string, phase: string, draft: string): SendSettlement | undefined {
  const state = draftListFor(sessionId)
  const pending = state.pendingSend
  if (pending === null) return undefined
  if (phase === 'adjudicating' || phase === 'submitting' || phase === 'sending') {
    if (!pending.sawBusy) publish(sessionId, { ...state, pendingSend: { ...pending, sawBusy: true } })
    return undefined
  }
  if (phase !== 'plain' && phase !== 'claimed') return undefined
  if (!pending.sawBusy) return undefined
  const accepted = draft === ''
  if (!accepted) {
    publish(sessionId, { ...state, pendingSend: null })
    return { accepted: false }
  }
  let items = state.items.filter((item) => item.id !== pending.draftId)
  if (items.length < 2) items = [...items, blankItem()]
  if (!items.some(isBlank)) items.push(blankItem())
  const activeId = state.activeId === pending.draftId
    ? (items.find((item) => item.snapshot.text.trim() !== '')?.id ?? items[0]!.id)
    : state.activeId
  const next = items.find((item) => item.id === activeId)
  publish(sessionId, { ...state, items, activeId, pendingSend: null })
  return { accepted: true, nextSnapshot: copySnapshot(next!.snapshot) }
}
