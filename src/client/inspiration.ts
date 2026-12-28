/**
 * Inspiration prompts for an empty composer, as store transitions (the popover, the composer
 * star and the automatic run drive them through these functions only).
 *
 * Behaviour (user decisions):
 * - A click on the star with an empty composer opens the popover. It shows the prompts
 *   already made for this point of the conversation without asking the model again; only when
 *   none exist yet are they requested.
 * - A click on the star while the popover is open closes it. Only the More inspiration button at the foot
 *   of the popover asks for more: two, added as a new row below the others.
 * - Picking a prompt writes it into the composer and closes the popover (user decision).
 *   Closing keeps the prompts for the next click.
 * - With auto-inspiration on, prompts are generated after every agent reply, whether or not the
 *   user is looking, and the popover opens on its own while the composer is empty, unless the
 *   user already closed it for this point.
 *
 * @module dsh-easy-prompt/client/inspiration
 */

import type { TFn } from './locales.js'
import { INSPIRATION_REQUEST, POST, type InspirationRequest } from '../api-routes.js'
import { postJson, type ApiResponse } from './api.js'
import { failureText, transportFailureText } from './refine.js'
import { notify, storeFor, type InputActionsFace, type InspirationState } from './store.js'

/** The well-formed prompts of a reply, or null when it carries none. */
function parseReply(data: ApiResponse): { key: string; prompts: string[] } | null {
  if (data.ok !== true || !Array.isArray(data.prompts)) return null
  const prompts = data.prompts.filter((item): item is string => typeof item === 'string' && item !== '')
  return { key: typeof data.key === 'string' ? data.key : '', prompts }
}

/**
 * Send one `/inspiration` request and apply its reply. A reply naming a new point of the
 * conversation replaces the prompts; a failure keeps them and leaves a note.
 *
 * @param sessionId - the session.
 * @param request - what to ask for.
 * @param t - localized copy lookup.
 * @param showAutomatically - checks the live draft before automatically opening the panel.
 */
async function send(sessionId: string, request: InspirationRequest, t: TFn, showAutomatically?: () => boolean): Promise<void> {
  const state = storeFor(sessionId).inspiration
  state.controller?.abort()
  const controller = new AbortController()
  state.controller = controller
  state.generating = request === INSPIRATION_REQUEST.more || !state.current || state.prompts.length === 0
  state.error = null
  notify(sessionId)
  let reply: ReturnType<typeof parseReply> = null
  let error: string | null = null
  try {
    const data = await postJson(POST.inspiration, { sessionId, request }, controller.signal)
    reply = parseReply(data)
    if (reply === null) error = failureText(data, t)
  } catch (failure) {
    error = transportFailureText(failure, t)
  }
  // A dismissed or superseded request no longer owns any state, even if its transport resolves.
  if (state.controller !== controller || controller.signal.aborted) return
  state.controller = null
  state.generating = false
  state.error = showAutomatically === undefined || state.open ? error : null
  if (reply !== null) {
    apply(state, reply.key, reply.prompts)
    if (!state.open && state.prompts.length > 0 && state.dismissedKey !== state.key && showAutomatically?.() === true) {
      state.open = true
    }
  }
  notify(sessionId)
}

function apply(state: InspirationState, key: string, prompts: readonly string[]): void {
  if (key !== state.key) {
    state.key = key
    state.dismissedKey = ''
  }
  state.prompts = prompts
  state.current = true
}

/**
 * The star was clicked with an empty composer: it toggles the popover. Opening shows the
 * prompts already made, asking for some only when there are none; a click while it is open
 * closes it (user decision), the prompts kept.
 *
 * @param sessionId - the session.
 * @param t - localized copy lookup.
 */
export function clickInspiration(sessionId: string, t: TFn, waitingForReply = false): void {
  const state = storeFor(sessionId).inspiration
  if (state.open) {
    dismissInspiration(sessionId)
    return
  }
  state.open = true
  state.waitingForReply = waitingForReply
  state.error = null
  notify(sessionId)
  if (waitingForReply) return
  // The host answers with the made ones at once, or generates them; either way the reply also
  // tells whether the conversation moved on since they were made.
  void send(sessionId, INSPIRATION_REQUEST.get, t)
}

/**
 * The popover's More inspiration button: ask for two more prompts, added below the others. Ignored
 * while a request is already on its way.
 *
 * @param sessionId - the session.
 * @param t - localized copy lookup.
 */
export function requestMoreInspiration(sessionId: string, t: TFn): void {
  const state = storeFor(sessionId).inspiration
  if (!state.open || state.waitingForReply || state.controller !== null) return
  void send(sessionId, INSPIRATION_REQUEST.more, t)
}

/** Close the popover; the prompts stay for the next click. */
export function dismissInspiration(sessionId: string): void {
  const state = storeFor(sessionId).inspiration
  if (!state.open) return
  closeInspiration(state)
  notify(sessionId)
}

function closeInspiration(state: InspirationState): void {
  if (state.open && !state.waitingForReply) state.dismissedKey = state.key
  state.open = false
  state.waitingForReply = false
  state.controller?.abort()
  state.controller = null
  state.generating = false
  state.error = null
}

/**
 * A new turn started: the prompts belong to the reply before it. Close the popover and hold
 * the made prompts back until the host confirms them for the point the user asks about.
 *
 * @param sessionId - the session.
 */
export function retireInspiration(sessionId: string): void {
  const state = storeFor(sessionId).inspiration
  // Automatic requests can be in flight before there is a visible panel to dismiss.
  closeInspiration(state)
  state.current = false
  notify(sessionId)
}

/**
 * The composer mounted again after being away (another session was showing): the conversation may
 * have moved on unseen, so closed prompts are held back until the host confirms them. An open
 * popover is left as it was.
 *
 * @param sessionId - the session.
 */
export function doubtInspiration(sessionId: string): void {
  const state = storeFor(sessionId).inspiration
  if (!state.open) state.current = false
}

/**
 * Put one prompt into the composer and close the popover (user decision); the prompts
 * are kept, so clearing the composer and clicking the star shows them again.
 *
 * @param sessionId - the session.
 * @param text - the prompt.
 * @param actions - the composer face.
 */
export function pickInspiration(sessionId: string, text: string, actions: InputActionsFace | null): void {
  if (actions === null) return
  actions.setDraft(text)
  dismissInspiration(sessionId)
}

/**
 * Keep the popover in step with the composer: it belongs to an empty composer, so typing (or
 * sending) closes it.
 * Call it whenever the draft or the popover's open state changes: a popover opened by a reply that
 * arrived after the user started typing must close too.
 *
 * @param sessionId - the session.
 * @param draft - the composer's current text.
 */
export function closeOnEdit(sessionId: string, draft: string): void {
  const state = storeFor(sessionId).inspiration
  if (!state.open || draft.trim() === '') return
  dismissInspiration(sessionId)
}

/**
 * Show prompts made after an agent reply (call only while the auto-inspiration default is on): ask the host for
 * them (it generates them once per reply, see the host's InspirationBook) and open the popover for
 * an empty composer, unless the user closed it for this point. Failures stay silent: nobody asked.
 *
 * @param sessionId - the session.
 * @param draft - reads the composer's text now: the reply can arrive after the user started
 *   typing, and the popover must not open over their draft then (it left them stuck).
 * @param t - localized copy lookup.
 */
export async function autoInspiration(sessionId: string, draft: () => string, t: TFn): Promise<void> {
  if (draft().trim() !== '') return
  const state = storeFor(sessionId).inspiration
  if (state.controller !== null || state.waitingForReply) return
  await send(sessionId, INSPIRATION_REQUEST.get, t, () => draft().trim() === '')
}
